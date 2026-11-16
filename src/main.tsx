import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import { TooltipProvider } from "./components/ui/misc";
import "./index.css";
import { AuthProvider } from "./lib/auth";
import { BusinessProvider } from "./lib/business";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <BusinessProvider>
          <TooltipProvider>
            <App />
            <Toaster richColors position="top-right" closeButton />
          </TooltipProvider>
        </BusinessProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
