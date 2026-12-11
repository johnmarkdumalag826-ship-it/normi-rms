import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { User, UserRole, Department, Course, Announcement } from '../types';
import AnnouncementsList from './AnnouncementsList';
import { login as loginRequest, signUp, forgotPassword, resetPassword } from '../api/auth';
import { listDepartments, listCourses } from '../api/lookups';
import { ApiError, API_URL } from '../api/client';
import { Alert, BrandLogo, Button, Card, IconButton, Input, Select, roleDescriptions, roleLabels } from '../ui';

interface LoginProps {
  onLoginSuccess: (user: User) => void;
  /** Shown below the sign-in box: everyone may read them, even before signing in. */
  announcements?: Announcement[];
}

// Admin accounts are never made here: they are created by the school's technical team.
type SignUpRole = Exclude<UserRole, 'admin'>;
// Requirements 2 and 4: a person registers as a Student, or ticks one or more of these.
// "Instructor" is the Adviser role (shown as "Adviser / Instructor" in the app).
const staffRoles: { role: SignUpRole; label: string }[] = [
  { role: 'panelist', label: 'Panel Member' },
  { role: 'adviser', label: 'Instructor (Adviser)' },
  { role: 'coordinator', label: 'Coordinator' },
];

type Screen = 'sign-in' | 'sign-up' | 'sent' | 'forgot';

// Students and advisers say which department and program they belong to; a coordinator only
// the department; a panel member neither. With several roles, the strictest one counts.
const needsDepartment = (roles: SignUpRole[]) => roles.some(r => r !== 'panelist');
const needsProgram = (roles: SignUpRole[]) => roles.some(r => r === 'student' || r === 'adviser');

export default function Login({ onLoginSuccess, announcements = [] }: LoginProps) {
  const [screen, setScreen] = useState<Screen>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountKind, setAccountKind] = useState<'student' | 'staff'>('student');
  const [staffPicks, setStaffPicks] = useState<SignUpRole[]>([]);
  const roles: SignUpRole[] = accountKind === 'student' ? ['student'] : staffPicks;
  const toggleStaffRole = (r: SignUpRole) =>
    setStaffPicks(prev => (prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]));
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Students and advisers also pick their department and program; a coordinator only the department.
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [courseId, setCourseId] = useState('');

  // Forgot password: step 1 emails a code to the address, step 2 uses it to set a new password.
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotInfo, setForgotInfo] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [postResetMessage, setPostResetMessage] = useState<string | null>(null);

  useEffect(() => {
    listDepartments().then(setDepartments).catch(() => {});
  }, []);

  // The course list follows the chosen department; picking a new department clears the old course.
  useEffect(() => {
    if (!departmentId) {
      setCourses([]);
      setCourseId('');
      return;
    }
    let cancelled = false;
    listCourses(departmentId).then(list => { if (!cancelled) setCourses(list); }).catch(() => {});
    setCourseId('');
    return () => { cancelled = true; };
  }, [departmentId]);

  const goTo = (next: Screen) => {
    setScreen(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setForgotStep('request');
    setForgotEmail('');
    setForgotInfo(null);
    setResetCode('');
    setResetPasswordValue('');
    setResetConfirmPassword('');
    setPostResetMessage(null);
  };

  // Say which address was tried, so a wrong or blocked address is easy to spot (for example on a phone).
  const networkMessage = `We could not reach the server at ${API_URL.replace(/\/api\/?$/, '')}. Check that this device is on the same network as the computer that runs the system, then try again.`;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const { user } = await loginRequest(email.trim().toLowerCase(), password);
      onLoginSuccess(user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.status === 400 || err.status === 401
            ? 'That email or password is not correct. Please check them and try again. If you have not registered yet, choose “Register”.'
            : err.message,
        );
      } else {
        setError(networkMessage);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (roles.length === 0) {
      setError('Please tick at least one: Panel Member, Instructor (Adviser) or Coordinator.');
      return;
    }
    if (needsDepartment(roles) && (!departmentId || (needsProgram(roles) && !courseId))) {
      setError(needsProgram(roles) ? 'Please choose your department and program.' : 'Please choose your department.');
      return;
    }
    if (password.length < 8) {
      setError('Your password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The two passwords are not the same. Please type them again.');
      return;
    }
    setIsSubmitting(true);
    try {
      await signUp({
        name: name.trim(), email: email.trim().toLowerCase(), password, roles,
        ...(needsDepartment(roles) ? { departmentId } : {}),
        ...(needsProgram(roles) ? { courseId } : {}),
      });
      setScreen('sent');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : networkMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const { message } = await forgotPassword(forgotEmail.trim().toLowerCase());
      setForgotInfo(message);
      setForgotStep('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : networkMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (resetPasswordValue.length < 8) {
      setError('Your new password must be at least 8 characters long.');
      return;
    }
    if (resetPasswordValue !== resetConfirmPassword) {
      setError('The two new passwords are not the same. Please type them again.');
      return;
    }
    setIsSubmitting(true);
    try {
      const { message } = await resetPassword(forgotEmail.trim().toLowerCase(), resetCode.trim(), resetPasswordValue);
      goTo('sign-in');
      setPostResetMessage(message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : networkMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const passwordToggle = (
    <IconButton
      icon={showPassword ? EyeOff : Eye}
      label={showPassword ? 'Hide password' : 'Show password'}
      onClick={() => setShowPassword(v => !v)}
      aria-pressed={showPassword}
    />
  );

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12 flex flex-col items-center">
      <div className="w-full max-w-md space-y-8">
        {/* School name */}
        <div className="text-center space-y-3">
          <BrandLogo className="mx-auto h-24" />
          <div>
            <p className="font-serif text-xl font-bold text-navy-900 sm:text-2xl">Northern Mindanao Colleges, Inc.</p>
            <p className="text-sm text-slate-600">Research Management System</p>
          </div>
        </div>

        <Card className="space-y-6">
          {screen === 'sign-in' && (
            <form onSubmit={handleSignIn} className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Sign in to your account</h1>
                <p className="mt-1 text-sm text-slate-600">Type your email and password.</p>
              </div>

              {error && <Alert tone="danger" title="We could not sign you in">{error}</Alert>}
              {!error && postResetMessage && <Alert tone="success" title="Password changed">{postResetMessage}</Alert>}

              <Input
                label="Email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder=""
                autoComplete=""
              />

              <div className="space-y-1">
                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="current-password"
                  adornment={passwordToggle}
                />
                <button
                  type="button"
                  onClick={() => goTo('forgot')}
                  className="min-h-11 text-sm font-semibold text-blue-800 hover:underline cursor-pointer"
                >
                  Forgot your password?
                </button>
              </div>

              <Button type="submit" className="w-full" loading={isSubmitting}>{isSubmitting ? 'Signing In…' : 'Sign In'}</Button>

              <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-700">
                Not registered yet?{' '}
                <button type="button" onClick={() => goTo('sign-up')} className="min-h-11 font-semibold text-blue-800 hover:underline cursor-pointer">
                  Register
                </button>
              </p>
            </form>
          )}

          {screen === 'sign-up' && (
            <form onSubmit={handleSignUp} className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Register</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Fill in your details. An Admin will check and approve your registration, and then you can sign in.
                </p>
              </div>

              {error && <Alert tone="danger" title="We could not register you">{error}</Alert>}

              <Input
                label="Full name"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Juan Dela Cruz"
                autoComplete="name"
              />
              <Input
                label="Email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="username"
              />
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold text-slate-900">I am a…</legend>
                {([['student', 'Student'], ['staff', 'Faculty or staff']] as const).map(([kind, label]) => (
                  <label key={kind} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50">
                    <input
                      type="radio"
                      name="account-kind"
                      value={kind}
                      checked={accountKind === kind}
                      onChange={() => setAccountKind(kind)}
                      className="h-5 w-5 accent-blue-800"
                    />
                    {label}
                  </label>
                ))}
                {accountKind === 'student' && <p className="text-sm text-slate-600">{roleDescriptions.student}</p>}
              </fieldset>
              {accountKind === 'staff' && (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-sm font-semibold text-slate-900">
                    My roles <span className="font-normal text-slate-600">(tick all that apply)</span>
                  </legend>
                  {staffRoles.map(({ role: r, label }) => (
                    <label key={r} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50">
                      <input
                        type="checkbox"
                        checked={staffPicks.includes(r)}
                        onChange={() => toggleStaffRole(r)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-blue-800"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{label}</span>
                        <span className="block text-sm text-slate-600">{roleDescriptions[r]}</span>
                      </span>
                    </label>
                  ))}
                  <p className="text-sm text-slate-600">
                    One account holds all your roles. After you sign in, you can switch between them from the menu.
                  </p>
                </fieldset>
              )}
              {needsDepartment(roles) && (
                <Select
                  label="Department"
                  required
                  value={departmentId}
                  onChange={e => setDepartmentId(e.target.value)}
                  hint={roles.includes('adviser') ? 'The department you teach or advise in.' : roles.includes('coordinator') ? 'The department you coordinate.' : undefined}
                >
                  <option value="" disabled>Choose your department…</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              )}
              {needsProgram(roles) && (
                <Select
                  label="Program"
                  required
                  value={courseId}
                  onChange={e => setCourseId(e.target.value)}
                  disabled={!departmentId}
                  hint={!departmentId ? 'Choose a department first.' : roles.includes('adviser') ? 'The program you teach or advise.' : undefined}
                >
                  <option value="" disabled>Choose your program…</option>
                  {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              )}
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={e => setPassword(e.target.value)}
                hint="At least 8 characters."
                autoComplete="new-password"
                adornment={passwordToggle}
              />
              <Input
                label="Confirm Password"
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />

              <Button type="submit" className="w-full" loading={isSubmitting}>{isSubmitting ? 'Registering…' : 'Register'}</Button>

              <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-700">
                Already registered?{' '}
                <button type="button" onClick={() => goTo('sign-in')} className="min-h-11 font-semibold text-blue-800 hover:underline cursor-pointer">
                  Sign in
                </button>
              </p>
            </form>
          )}

          {screen === 'sent' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">You are registered</h1>
                <p className="mt-1 text-sm text-slate-600">Thank you, {name.trim() || 'friend'}.</p>
              </div>
              <Alert tone="success" title="What happens next">
                An Admin needs to approve your registration first. When it is approved, come back to this page and sign in with
                the email and password you just chose.
              </Alert>
              <Button className="w-full" onClick={() => goTo('sign-in')}>Go to Sign In</Button>
            </div>
          )}

          {screen === 'forgot' && forgotStep === 'request' && (
            /* Only you can ever set your password — not even an Admin — so getting back in
               starts with proving you control your own inbox. */
            <form onSubmit={handleForgotRequest} className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Forgot your password?</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Type your email and we will send a 6-digit code to it. Only you can use it to set a new password.
                </p>
              </div>

              {error && <Alert tone="danger" title="We could not send the code">{error}</Alert>}

              <Input
                label="Email"
                type="email"
                required
                value={forgotEmail}
                onChange={e => setForgotEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="username"
              />

              <Button type="submit" className="w-full" loading={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send Code'}</Button>
              <Button type="button" variant="secondary" icon={ArrowLeft} fullWidth onClick={() => goTo('sign-in')}>
                Go Back to Sign In
              </Button>
            </form>
          )}

          {screen === 'forgot' && forgotStep === 'reset' && (
            <form onSubmit={handleForgotReset} className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Enter your code</h1>
                <p className="mt-1 text-sm text-slate-600">{forgotInfo}</p>
              </div>

              {error && <Alert tone="danger" title="We could not change your password">{error}</Alert>}

              <Input
                label="6-digit code"
                required
                inputMode="numeric"
                maxLength={6}
                value={resetCode}
                onChange={e => setResetCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
              />
              <Input
                label="New password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={resetPasswordValue}
                onChange={e => setResetPasswordValue(e.target.value)}
                hint="At least 8 characters."
                autoComplete="new-password"
                adornment={passwordToggle}
              />
              <Input
                label="Confirm Password"
                type={showPassword ? 'text' : 'password'}
                required
                value={resetConfirmPassword}
                onChange={e => setResetConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />

              <Button type="submit" className="w-full" loading={isSubmitting}>{isSubmitting ? 'Changing…' : 'Change Password'}</Button>
              <p className="text-center text-sm text-slate-700">
                Did not get a code, or did it expire?{' '}
                <button type="button" onClick={() => { setForgotStep('request'); setError(null); }} className="min-h-11 font-semibold text-blue-800 hover:underline cursor-pointer">
                  Send it again
                </button>
              </p>
              <Button type="button" variant="secondary" icon={ArrowLeft} fullWidth onClick={() => goTo('sign-in')}>
                Go Back to Sign In
              </Button>
            </form>
          )}
        </Card>

        <AnnouncementsList announcements={announcements} limit={3} />
      </div>
    </div>
  );
}
