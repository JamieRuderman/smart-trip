import { useTranslation } from "react-i18next";

export function DataCredit() {
  const { t } = useTranslation();
  return (
    <>
      {t("bottomInfo.dataProvidedBy")}{" "}
      <a
        href="https://511.org"
        target="_blank"
        rel="noopener noreferrer"
        className="text-foreground underline-offset-2 hover:underline"
      >
        511.org
      </a>
      .
    </>
  );
}
