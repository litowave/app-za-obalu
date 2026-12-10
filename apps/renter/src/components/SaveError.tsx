import { SESSION_EXPIRED, signInAgain } from "@/lib/supabase";
import { Button, ErrorText } from "./ui";

/** Greška spremanja; kad je prijava istekla, uz nju gumb za ponovnu prijavu. */
export function SaveError({ error }: { error: string | null }) {
  return (
    <>
      <ErrorText>{error}</ErrorText>
      {error === SESSION_EXPIRED ? (
        <Button title="Prijavi se ponovno" block onPress={signInAgain} />
      ) : null}
    </>
  );
}
