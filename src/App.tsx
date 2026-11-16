import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { FullPageLoader, RequireAdmin, RequireAuth, RequireBusiness } from "./components/layout/Guards";
import { Skyline } from "./components/landing/Skyline";
import { Button } from "./components/ui/button";
import Landing from "./pages/public/Landing";

const Login = lazy(() => import("./pages/public/Login"));
const AuthCallback = lazy(() => import("./pages/public/AuthCallback"));
const BookingPage = lazy(() => import("./pages/public/BookingPage"));
const MyBookings = lazy(() => import("./pages/public/MyBookings"));
const Profile = lazy(() => import("./pages/public/Profile"));
const Onboarding = lazy(() => import("./pages/app/Onboarding"));
const Dashboard = lazy(() => import("./pages/app/Dashboard"));
const Appointments = lazy(() => import("./pages/app/Appointments"));
const Customers = lazy(() => import("./pages/app/Customers"));
const Services = lazy(() => import("./pages/app/Services"));
const Team = lazy(() => import("./pages/app/Team"));
const Invoices = lazy(() => import("./pages/app/Invoices"));
const InvoiceDetail = lazy(() => import("./pages/app/InvoiceDetail"));
const Payments = lazy(() => import("./pages/app/Payments"));
const Reports = lazy(() => import("./pages/app/Reports"));
const Automation = lazy(() => import("./pages/app/Automation"));
const Subscription = lazy(() => import("./pages/app/Subscription"));
const Settings = lazy(() => import("./pages/app/Settings"));
const Admin = lazy(() => import("./pages/admin/Admin"));

function NotFound() {
  return (
    <div className="relative isolate grid min-h-screen place-items-center overflow-hidden px-6 text-center">
      <Skyline intensity="soft" />
      <div className="relative z-10">
        <p className="font-display text-8xl font-bold text-white/90">404</p>
        <p className="mt-3 text-indigo-100/80">This street doesn't exist in our city.</p>
        <Button asChild variant="glow" className="mt-6"><Link to="/">Take me home</Link></Button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/b/:slug" element={<BookingPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/my" element={<MyBookings />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<Admin />} />
          </Route>
          <Route element={<RequireBusiness />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="appointments" element={<Appointments />} />
              <Route path="customers" element={<Customers />} />
              <Route path="services" element={<Services />} />
              <Route path="team" element={<Team />} />
              <Route path="invoices" element={<Invoices />} />
              <Route path="invoices/:id" element={<InvoiceDetail />} />
              <Route path="payments" element={<Payments />} />
              <Route path="reports" element={<Reports />} />
              <Route path="automation" element={<Automation />} />
              <Route path="subscription" element={<Subscription />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
