import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { finishOnboarding, readAnswers } from "../onboarding/answers";
import { AuthScreen, Field } from "../onboarding/AuthScreen";
import { BAD_EMAIL, EMAIL_PATTERN, describeAuthError, type AuthErrors } from "../onboarding/authErrors";
import { isOnboarded } from "../onboarding/onboardingStatus";

const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,32}$/;

// The same rules the server enforces (app/schemas.py).
const PASSWORD_RULES = [
  { label: "8+ characters", error: "Password needs 8 or more.", test: (p: string) => p.length >= 8 },
  { label: "A capital", error: "Password needs a capital letter.", test: (p: string) => /[A-Z]/.test(p) },
  { label: "A number", error: "Password needs a number.", test: (p: string) => /[0-9]/.test(p) },
];

type FieldName = "name" | "username" | "email" | "password";

export function Signup() {
  const { signup, refreshUser } = useAuth();
  const { themeId } = useTheme();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<FieldName, string>>({ name: "", username: "", email: "", password: "" });
  const [errors, setErrors] = useState<AuthErrors>({});
  const [active, setActive] = useState<FieldName | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const name = values.name.trim();
  const email = values.email.trim();
  const username = values.username.trim();

  const lines: Record<FieldName, string> = {
    name: name ? `Hi, ${name.split(/\s+/)[0].slice(0, 16)}!` : "What should I call you?",
    username: "Pick a username.",
    email: "Your email goes here.",
    password: "Not looking. Promise.",
  };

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
    if (!username) found.username = "Pick a username.";
    else if (username.length < 3) found.username = "Username needs 3 or more.";
    else if (!USERNAME_PATTERN.test(username)) found.username = "Use only letters, numbers, _ and . (32 at most).";
    if (!EMAIL_PATTERN.test(email)) found.email = BAD_EMAIL;
    const brokenRule = PASSWORD_RULES.find((rule) => !rule.test(values.password));
    if (brokenRule) found.password = brokenRule.error;
    if (Object.keys(found).length > 0) return fail(found);

    setErrors({});
    setSubmitting(true);
    try {
      const token = await signup(email, values.password, username, name || undefined);
      if (!token.email_verified) {
        navigate("/verify-email", { state: { email } });
      } else if (readAnswers().complete) {
        await finishOnboarding(themeId, refreshUser);
        navigate("/");
      } else {
        navigate(token.onboarding_completed || isOnboarded() ? "/" : "/preferences");
      }
    } catch (err) {
      fail(describeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title="Create your account"
      greeting="Let's save your spot."
      submitLabel="Create account"
      submitting={submitting}
      errors={errors}
      attempt={attempt}
      typing={active && { field: active, length: values[active].length, line: lines[active] }}
      onSubmit={handleSubmit}
      footer={
        <Link to="/login" className="inline-flex min-h-11 items-center px-3 text-text-primary hover:underline">
          I already have an account
        </Link>
      }
    >
      <Field id="signup-name" label="Name (optional)" autoComplete="name" maxLength={80} {...bind("name")} />
      <Field
        id="signup-username"
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.username}
        {...bind("username")}
      />
      <Field
        id="signup-email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        error={errors.email}
        {...bind("email")}
      />
      <Field
        id="signup-password"
        label="Password"
        type="password"
        autoComplete="new-password"
        error={errors.password}
        hint={
          <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs">
            {PASSWORD_RULES.map((rule) => {
              const met = rule.test(values.password);
              return (
                <li key={rule.label} className={`flex items-center gap-1 ${met ? "text-text-primary" : "text-text-secondary"}`}>
                  <Check
                    size={14}
                    strokeWidth={3}
                    aria-hidden="true"
                    className={`transition-opacity ${met ? "text-success" : "opacity-30"}`}
                  />
                  {rule.label}
                  {met && <span className="sr-only">, done</span>}
                </li>
              );
            })}
          </ul>
        }
        {...bind("password")}
      />
    </AuthScreen>
  );
}
