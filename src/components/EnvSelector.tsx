import { useStore } from "../store";

const CONFIGURE_VALUE = "__loris_configure__";

export function EnvSelector({ className = "" }: { className?: string }) {
  const project = useStore((s) => s.project);
  const activeEnvPath = useStore((s) => s.activeEnvPath);
  const setActiveEnv = useStore((s) => s.setActiveEnv);
  const setMainView = useStore((s) => s.setMainView);
  const mainView = useStore((s) => s.mainView);

  if (!project) return null;

  function onEnvChange(value: string) {
    if (value === CONFIGURE_VALUE) {
      setMainView("environments");
      return;
    }
    setActiveEnv(value || null);
    if (mainView === "environments") {
      setMainView("request");
    }
  }

  return (
    <label
      className={`flex shrink-0 items-center gap-2 text-[var(--font-size-sm)] text-[var(--text-muted)] ${className}`}
    >
      Env
      <select
        value={activeEnvPath ?? ""}
        onChange={(e) => onEnvChange(e.target.value)}
        className="field px-2 py-1 text-[var(--text)]"
      >
        <option value="">None</option>
        {project.environments.map((env) => (
          <option key={env.path} value={env.path}>
            {env.name}
          </option>
        ))}
        <option value={CONFIGURE_VALUE}>Configure…</option>
      </select>
    </label>
  );
}
