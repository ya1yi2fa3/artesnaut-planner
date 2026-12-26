import test from "node:test";
import assert from "node:assert/strict";
import { buildId, fetchBuild } from "../frontend/src/lib/bdFetch.ts";

const signal = new AbortController().signal;
test("only official individual links or a bare ID can select a build", () => {
  for (const input of [" A01 ", "https://www.artesnaut.com/app/build?id=A01",
    "https://artesnaut.com/wiki/builds/?id=A01&lang=ja", "http://artesnaut.com/wiki/builds?lang=en&id=A01#top"]) {
    assert.equal(buildId(input), "A01");
  }
  for (const part of ["artesnaut.com:443/app/build?id=a", "evil.test/app/build?id=a", "a@artesnaut.com/app/build?id=a",
    "artesnaut.com/wiki/builds/?lang=ja", "artesnaut.com/wiki/builds/?id=a&id=b", "artesnaut.com/app/build?id=x%2Fy",
    "artesnaut.com/app/build/../build?id=a", "artesnaut.com/app/build?id=" + "a".repeat(65)]) {
    assert.throws(() => buildId("https://" + part));
  }
});

test("auto tries the three servers only for unreadable documents and requests no personal fields", async () => {
  const visited: string[] = [];
  const result = await fetchBuild("https://artesnaut.com/wiki/builds/?lang=ja&id=A01&extra=private", "auto", signal, async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://firestore.googleapis.com");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.referrerPolicy, "no-referrer");
    assert.ok(!/author|private|characterName|description|lang=/.test(url.href));
    visited.push(url.pathname.split("/").slice(-2).join("/"));
    const mask = url.searchParams.getAll("mask.fieldPaths");
    if (visited.length <= 3) assert.deepEqual(mask, ["status"]);
    else {
      assert.ok(mask.includes("status") && mask.includes("items") && mask.includes("skillIds"));
      assert.ok(mask.includes("jobExp") && mask.includes("subJobExps"));
    }
    if (visited.length < 3) return new Response(null, { status: visited.length === 1 ? 403 : 404 });
    return Response.json({fields:{status:{integerValue:"2"},authorId:{stringValue:"ignored"}}});
  });
  assert.deepEqual(visited, ["CharacterBuilds/A01","CharacterBuildsGlobal/A01","CharacterBuildsChina/A01","CharacterBuildsChina/A01"]);
  assert.deepEqual(Object.keys(result.fields), ["status"]);
});

test("private builds never trigger a loadout request and visibility is checked again on import", async () => {
  for (const initial of ["1", "2"]) {
    const masks: string[][] = [];
    await assert.rejects(fetchBuild("A01", "auto", signal, async input => {
      masks.push(new URL(String(input)).searchParams.getAll("mask.fieldPaths"));
      return Response.json({fields:{status:{integerValue:masks.length === 1 ? initial : "1"}}});
    }), /公開状態/);
    assert.deepEqual(masks[0], ["status"]);
    assert.equal(masks.length, initial === "1" ? 1 : 2);
  }
});

test("nonpublic, malformed, oversized or failed replies stop without fallback", async () => {
  for (const response of [new Response(null,{status:500}), new Response("x".repeat(2097153)), new Response("{"),
    ...[null,{integerValue:"1"},{integerValue:2},{doubleValue:2},{stringValue:"2"},{integerValue:"2",booleanValue:false}]
      .map(status => Response.json({fields:{status}}))]) {
    let count=0;
    await assert.rejects(fetchBuild("A01", "auto", signal, async () => { count++; return response; }));
    assert.equal(count,1);
  }
  await assert.rejects(fetchBuild("A01","cn",AbortSignal.abort(),async () => assert.fail()));
});

test("cancelling a pending preview stops the request without trying another server", async () => {
  const source = new AbortController();
  let calls = 0;
  const result = fetchBuild("A01", "auto", source.signal, async (_, init) => {
    calls++;
    return new Promise<Response>((_, reject) => init!.signal!.addEventListener("abort", () => reject(new Error())));
  });
  source.abort();
  await assert.rejects(result, /中止/);
  assert.equal(calls, 1);
});
