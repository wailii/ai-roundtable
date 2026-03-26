import { useEffect, useRef } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import ThemeToggle from "./components/ThemeToggle";
import { ThemeProvider, useTheme } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import DarkHome from "./pages/DarkHome";
import ChatRoom from "./pages/ChatRoom";
import Settings from "./pages/Settings";

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/dark/chat/:sessionId?"} component={ChatRoom} />
      <Route path={"/dark/settings"} component={Settings} />
      <Route path={"/dark"} component={DarkHome} />
      <Route path={"/chat/:sessionId?"} component={ChatRoom} />
      <Route path={"/settings"} component={Settings} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppChrome() {
  const { theme, setTheme } = useTheme();
  const [location, navigate] = useLocation();
  const syncingThemeFromRouteRef = useRef(false);
  const syncedRouteRef = useRef<string | null>(null);
  const currentLocation =
    typeof window !== "undefined" && window.location.search
      ? `${location}${window.location.search}`
      : location;

  useEffect(() => {
    if (!setTheme) return;
    if (syncedRouteRef.current === currentLocation) {
      return;
    }
    syncedRouteRef.current = currentLocation;

    const path = currentLocation.split("?")[0];
    const routeTheme =
      path === "/dark" ||
      path.startsWith("/dark/chat") ||
      path.startsWith("/dark/settings")
        ? "dark"
        : path === "/" || path.startsWith("/chat") || path.startsWith("/settings")
          ? "light"
          : null;

    if (!routeTheme || routeTheme === theme) {
      return;
    }

    syncingThemeFromRouteRef.current = true;
    setTheme(routeTheme);
  }, [currentLocation, setTheme]);

  useEffect(() => {
    const [path, query = ""] = currentLocation.split("?");
    const suffix = query ? `?${query}` : "";
    let nextLocation: string | null = null;

    if (path === "/" || path === "/dark") {
      nextLocation = theme === "dark" ? `/dark${suffix}` : `/${suffix}`;
    } else if (path.startsWith("/chat") || path.startsWith("/settings")) {
      nextLocation = theme === "dark" ? `/dark${path}${suffix}` : `${path}${suffix}`;
    } else if (path.startsWith("/dark/chat") || path.startsWith("/dark/settings")) {
      nextLocation =
        theme === "dark" ? `${path}${suffix}` : `${path.slice("/dark".length)}${suffix}`;
    }

    if (syncingThemeFromRouteRef.current) {
      syncingThemeFromRouteRef.current = false;
      return;
    }

    if (nextLocation && nextLocation !== currentLocation) {
      navigate(nextLocation, { replace: true });
    }
  }, [currentLocation, navigate, theme]);

  return (
    <>
      <TooltipProvider>
        <Toaster theme={theme} position="top-right" />
        {location !== "/404" && (
          <div className="pointer-events-none fixed right-4 top-4 z-40 sm:right-6 sm:top-6">
            <ThemeToggle className="pointer-events-auto" />
          </div>
        )}
        <Router />
      </TooltipProvider>
    </>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <AppChrome />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
