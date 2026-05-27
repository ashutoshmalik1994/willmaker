"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, setToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("demo@lawyered.test");
  const [password, setPassword] = useState("Demo1234!");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /**
   * Client-side checks. Confirm-password is a UX safeguard against
   * typos -- it is intentionally NOT sent to the backend, which only
   * needs the single password (see auth.dto.ts). Returns an error
   * string, or '' when the input is valid.
   */
  function validate(): string {
    if (!email.trim()) return "Please enter your email.";
    if (password.length < 8) return "Password must be at least 8 characters.";
    if (mode === "signup") {
      if (!confirmPassword) return "Please confirm your password.";
      if (password !== confirmPassword) return "Passwords do not match.";
    }
    return "";
  }

  async function submit() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setBusy(true);
    try {
      const fn = mode === "login" ? api.login : api.signup;
      const res = await fn(email, password);
      setToken(res.accessToken);
      router.push("/wills");
    } catch (e: any) {
      setError(e.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  /** Switch between login and signup, clearing transient state. */
  function switchMode() {
    setMode(mode === "login" ? "signup" : "login");
    setConfirmPassword("");
    setError("");
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Lawyered Will Maker</h1>
        <p className="sub">
          {mode === "login"
            ? "Sign in to continue your will."
            : "Create an account to begin."}
        </p>

        <div className="field">
          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </div>

        <div className="field">
          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </div>

        {/* Confirm-password only appears when signing up. */}
        {mode === "signup" && (
          <div className="field">
            <label>Confirm password</label>
            <input
              type="password"
              value={confirmPassword}
              placeholder="Re-enter your password"
              onChange={(e) => setConfirmPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
            {/* Live mismatch hint, shown once the user has typed something. */}
            {confirmPassword.length > 0 && confirmPassword !== password && (
              <div className="msg-error" style={{ marginTop: 5 }}>
                Passwords do not match.
              </div>
            )}
          </div>
        )}

        {error && <div className="msg-error">{error}</div>}

        <button
          className="btn-primary"
          style={{ width: "100%", marginTop: 6 }}
          disabled={busy}
          onClick={submit}
        >
          {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Sign up"}
        </button>

        <p style={{ fontSize: 13, marginTop: 14, textAlign: "center" }}>
          {mode === "login" ? "No account? " : "Already have one? "}
          <a onClick={switchMode} style={{ cursor: "pointer" }}>
            {mode === "login" ? "Sign up" : "Sign in"}
          </a>
        </p>

        <div className="demo-hint">
          <strong>Demo login</strong> — demo@lawyered.test / Demo1234!
          <br />
          (already pre-filled; one completed will is waiting)
        </div>
      </div>
    </div>
  );
}
