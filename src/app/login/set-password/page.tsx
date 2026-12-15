import AuthShell from "../AuthShell";
import SetPasswordForm from "./SetPasswordForm";

export default function SetPasswordPage() {
  return (
    <AuthShell title="Set your password" subtitle="Choose a password for BTTC Payroll.">
      <SetPasswordForm />
    </AuthShell>
  );
}
