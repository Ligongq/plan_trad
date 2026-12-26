import { useTranslation } from "react-i18next";

export default function LegacyBacktests() {
  const { t } = useTranslation();
  return (
    <section className="mx-auto w-full max-w-3xl space-y-5 p-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("layout.legacyBacktests")}</h1>
        <p className="text-sm text-muted-foreground">{t("navigation.descriptions.legacyBacktests")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <a className="rounded-lg border p-4 font-medium hover:bg-muted" href="http://127.0.0.1:8899/backtest-tasks">
          {t("legacyBacktests.tasks")}
        </a>
        <a className="rounded-lg border p-4 font-medium hover:bg-muted" href="http://127.0.0.1:8899/first-board-research">
          {t("legacyBacktests.firstBoard")}
        </a>
      </div>
      <p className="text-sm text-muted-foreground">{t("legacyBacktests.startup")}</p>
    </section>
  );
}
