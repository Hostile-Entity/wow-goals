import { ReactNode } from "react";

/**
 * A toolbar that stays in place, above content that scrolls. Give each view its
 * own key, so it starts at the top. Notes lists scroll inside `.main`.
 */
export function Screen({ toolbar, children }: { toolbar?: ReactNode; children: ReactNode }) {
  return (
    <main className="screen">
      {toolbar}
      <div className="main">{children}</div>
    </main>
  );
}
