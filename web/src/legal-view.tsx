import { t } from './i18n.ts';

/** Un document long, découpé en articles numérotés. */
export const Articles = ({ sections }: { sections: [string, string[]][] }) => <>{sections.map(([heading, list], i) =>
  <section key={heading} className="space-y-1.5">
    <h2 className="text-[15px] leading-snug">{i + 1}. {t(heading)}</h2>
    {list.map(p => <p key={p}>{t(p)}</p>)}
  </section>)}</>;
