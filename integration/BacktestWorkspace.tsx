import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Reports } from "@/pages/Reports";

export default function BacktestWorkspace() {
  const { t } = useTranslation();
  const linkStyle = "rounded border px-3 py-1.5 text-sm hover:bg-muted focus-visible:ring-2";
  return (
    <>
      <nav aria-label={t("backtestWorkspace.nav")} className="flex flex-wrap gap-2 border-b px-6 py-3">
        <Link className={linkStyle} to="/research-lab">{t("backtestWorkspace.lab")}</Link>
        <a className={linkStyle} href="http://127.0.0.1:8899/backtest-tasks">{t("backtestWorkspace.tasks")}</a>
        <a className={linkStyle} href="http://127.0.0.1:8899/first-board-research">{t("backtestWorkspace.firstBoard")}</a>
      </nav>
      <Reports />
    </>
  );
}
