import { isPlainObject, listOf, setEnvironmentKey } from "../lib/team.ts";
import type { Menu, Team } from "../lib/types.ts";
import { Check, CheckList, ChoiceSelect } from "./controls.tsx";
import { verbatim } from "./verbatim.ts";

export function EnvironmentTab({ menu, team, update }: { menu: Menu; team: Team; update: (change: (team: Team) => Team) => void }) {
  const environment = isPlainObject(team.environment) ? team.environment : {};
  const defaults = menu.defaults.environment;
  const night = environment.night_skill_global_flag ?? defaults.night_skill_global_flag;
  return (
    <div className="tabSurface" data-testid="tab-panel-environment">
      <section className="subPanel">
        <h3>環境</h3>
        <div className="gridFields three">
          <label className="field">
            <span>時刻</span>
            <ChoiceSelect
              testId="env-hour"
              value={environment.hour}
              choices={menu.environment.hours.map((entry) => ({ value: entry.hour, label: `${entry.hour} 時（${entry.period}）` }))}
              noneLabel={`（既定 ${verbatim(defaults.hour)}）`}
              onChange={(value) => update((current) => setEnvironmentKey(current, "hour", value))}
            />
          </label>
          <div className="field">
            <span>常夜</span>
            <Check testId="env-night-flag" checked={night === true} label="全員に常夜を適用" onChange={(checked) => update((current) => setEnvironmentKey(current, "night_skill_global_flag", checked))} />
          </div>
        </div>
        <h4>場所・天候</h4>
        <CheckList
          testIdPrefix="env-fields"
          values={listOf(environment.fields)}
          choices={menu.environment.fields.map((name) => ({ value: name, label: name }))}
          onChange={(change) => update((current) => setEnvironmentKey(current, "fields", change(listOf(isPlainObject(current.environment) ? current.environment.fields : undefined))))}
        />
      </section>
    </div>
  );
}
