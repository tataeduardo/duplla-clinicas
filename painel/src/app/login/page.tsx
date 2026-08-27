import { LoginForm } from "@/components/login/login-form";
import { LoginHero } from "@/components/login/login-hero";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <LoginHero />
      <LoginForm />
    </main>
  );
}
