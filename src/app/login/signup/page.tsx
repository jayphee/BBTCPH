import { redirect } from "next/navigation";

/** Sign-up is closed: the super admin creates users in Settings. */
export default function SignUpPage() {
  redirect("/login");
}
