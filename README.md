# Artesnaut Build Planner

**English** · [日本語](./README.ja.md) · [繁體中文](./README.zh-TW.md)

How much more damage would a different sword deal against the same enemy? Build a party of one to five characters, try different jobs, skills, and equipment, and see how each change affects your stats and damage.

This unofficial tool has a Japanese interface. All calculations run in your browser.

## Quick start

1. In **キャラクター** (Character), set the level to 73, choose **ヒューマン** as the race and **フェンサー** as the main job. Leave the other settings at their defaults.
2. In **装備** (Equipment), equip a ★0 **ロングソード** with no title or options (OP).
3. Under **試算するスキル** (Skill to preview), select **攻撃** (Attack). Expand the target selector that starts with **対** and choose **ゴブリン** on **通常** (Normal) difficulty.
4. Note the results, then replace the sword in the same slot with a ★0 **デュエルソード** and compare.

| Weapon | Attack power | First hit (non-critical) | Expected damage across all hits |
| --- | ---: | ---: | ---: |
| ロングソード | 730 | 1,296–1,620 | ≈ 8,129 |
| デュエルソード | 925 | 1,607–2,009 | ≈ 9,824 |

In this example, switching to **デュエルソード** increases expected damage by about 21%. Open **能力値** (Stats) to see where the numbers come from, or toggle a skill in **スキル** (Skills) and compare again.

## Title skills

In **装備**, choose a title and check **刻銘** (Engraving) to unlock its DROP skills at any star level. The ×1.25 title stat multiplier applies only with **称号 DROPボーナス**. **OP DROPボーナス** works independently. **神器** fixes the item at ★3 and applies both bonuses when a title is present.

If you imported a build before engraving was supported, import it again to associate the skills with their equipment. Existing extra skills stay in saved builds.

## Supported version

5.7

## Reading the estimates

- **First-hit damage** assumes the first hit lands. The planner shows separate ranges for normal and critical hits, with hit chance listed separately.
- **Expected damage across all hits** includes the first hit, counts misses as zero, and accounts for critical hits and damage falloff on successive hits. It excludes the chance of the skill activating, splash damage, follow-up attacks, repeat activations, and poison.
- **Counterattacks, support attacks, follow-ups, and extra actions** each show the chance of activation for one eligible opportunity. Summons, traps, and poison have their own conditions. Adding these estimates together won't give you the expected damage for a full turn.

The planner estimates one action at a time. For a fair comparison, keep the enemy, difficulty, **環境・設定** (Environment & Settings), and **現在のカウント** (Current Counts) the same. Some skill costs, cooldowns, enemy traits, party bonuses, and random effects are outside the model, so results in the game may differ.

## Saving and sharing

Your browser saves your draft automatically. Export a backup before switching devices, moving to a different site, or clearing site data.

- **Export** — Open **保存・共有** (Save & Share), select **共有用の文字列を作成** (Create share string), then **コピー** (Copy). The string includes every party member's name and any extra fields retained from an import. Check the contents before sharing.
- **Import** — Paste a v2 string exported by this tool into the same tab and select **読み込む** (Import). A successful import replaces the current party. Export it first if you want to keep it.
- **Public game build** — In **保存・共有**, paste an in-game share link, an individual build URL from the [official Wiki](https://artesnaut.com/wiki/builds/?lang=ja), or a BD ID. **プレビュー** sends only the ID from your input to the game's Firestore service. Check the level and any missing entries before confirming. Confirmation replaces your entire party with one character. Unlisted IDs are retained but omitted from calculations.

The preview derives character level and job mastery from experience. Attack and Guard are basic actions. The build’s active skill list determines which actions and mastery skills are switched on. If job experience is missing, the preview flags any mastery it inferred from active skills.

## Run locally

Install Node.js 24.12 or later and npm. Run these commands from the repository root. In Windows PowerShell, you can use `npm.cmd` in place of `npm`.

```sh
npm ci --prefix frontend
npm test --prefix frontend
npm run build --prefix frontend
npm run preview --prefix frontend
```

Open the local URL printed in the terminal. The build reads `frontend/public.sqlite`, checks references, and generates static files for each game version. Serve `frontend/dist/` over HTTP at the site root or under a subdirectory. No separate database server or backend is required.

Visitors can download the code and data the site loads. For a private deployment, restrict access to the entire site, including the static data files.

## License and attribution

The project's original code and documentation are available under the [MIT License](./LICENSE). Include the copyright and permission notices when copying or distributing all or a substantial portion of the software.

This tool is not affiliated with the creators of Artesnaut. The game name, trademarks, in-game text, and game data belong to their respective rights holders. The project's MIT license does not cover those materials, including `frontend/public.sqlite` and the game data files generated during the build. Third-party packages retain their own licenses.
