"use client";

import { SignedInBar, SignIn, useMe, type Me } from "./signin";

/** Signs the visitor in (once), then renders the signed-in part. */
export function Gate({ needPatient, children, title, sub }: { needPatient?: boolean; title?: string; sub?: string; children: (me: Me) => React.ReactNode }) {
  const { me, refresh, signOut } = useMe();
  if (me === undefined) return <div className="d-skeleton h-40 rounded-panel bg-soft" aria-busy="true" />;
  if (!me || (needPatient && !me.patientId)) return <SignIn needPatient={needPatient} title={title} sub={sub} onSignedIn={() => void refresh()} />;
  return (
    <div className="space-y-6">
      <SignedInBar me={me} onSignOut={() => void signOut()} />
      {children(me)}
    </div>
  );
}
