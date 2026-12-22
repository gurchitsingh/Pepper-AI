import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { clearAnswers } from "../onboarding/answers";
import { AuthScreen, Field } from "../onboarding/AuthScreen";
import { BAD_EMAIL, EMAIL_PATTERN, describeAuthError, type AuthErrors } from "../onboarding/authErrors";
import { isOnboarded } from "../onboarding/onboardingStatus";

type FieldName = "email" | "password";

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<FieldName, string>>({ email: "", password: "" });
  const [errors, setErrors] = useState<AuthErrors>({});
  const [active, setActive] = useState<FieldName | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const email = values.email.trim();
  const lines: Record<FieldName, string> = { email: "Welcome back.", password: "Not looking. Promise." };

  function fail(next: AuthErrors) {
    setErrors(next);
    setAttempt((n) => n + 1);
  }

  const bind = (field: FieldName) => ({
    value: values[field],
    onValue: (value: string) => {
      setValues((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
    },
    onActive: (isActive: boolean) => setActive((prev) => (isActive ? field : prev === field ? null : prev)),
  });

  async function handleSubmit() {
    const found: AuthErrors = {};
    if (!EMAIL_PATTERN.test(email)) found.email = BAD_EMAIL;
    if (!values.password) found.password = "Type your password.";
    if (Object.keys(found).length > 0) return fail(found);

    setErrors({});
    setSubmitting(true);
    try {
      const token = await login(email, values.password);
      if (!token.email_verified) {
        navigate("/verify-email", { state: { email } });
      } else if (token.onboarding_completed || isOnboarded()) {
        clearAnswers(); // their profile already has answers; don't overwrite them
        navigate("/");
      } else {
        navigate("/preferences");
      }
    } catch (err) {
      fail(describeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title="Log in to Pepper"
      greeting="Welcome back."
      submitLabel="Log in"
      submitting={submitting}
      errors={errors}
      attempt={attempt}
      typing={active && { field: active, length: values[active].length, line: lines[active] }}
      onSubmit={handleSubmit}
      footer={
        <Link to="/signup" className="inline-flex min-h-11 items-center px-3 text-text-primary hover:underline">
          I'm new here
        </Link>
      }
    >
      <Field
        id="login-email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        error={errors.email}
        {...bind("email")}
      />
      <Field
        id="login-password"
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password}
        {...bind("password")}
      />
    </AuthScreen>
  );
}
