//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import type { ReactElement } from 'react';
import { createRoot, type Root as ReactRoot } from 'react-dom/client';
import { ErrorBoundary } from "react-error-boundary";

import App from './App.tsx';
import { ErrorFallback } from './ErrorFallback';
import { useAppTheme } from './hooks/use-theme';
import { ThemeContext } from './hooks/theme.context';
import { AuthProvider } from './hooks/use-auth';
import { bootstrapAuth, type IAuthService } from './services/rayfin-auth.service';
import { bootstrapLanguage } from './services/language.service';
import { AuthGate } from './components/auth-gate.component';
import { configureQueryCache } from './lib/query-cache';

import "./global.css"

// Keep only good answers: a failed query must be able to succeed later without reloading the app.
configureQueryCache({ isCacheableError: () => false });

const rayfinAuthService: IAuthService = bootstrapAuth();

function Root(): ReactElement {
    const { isDark, toggleTheme } = useAppTheme();

    return (
        <ThemeContext.Provider value={{ isDark, toggleTheme }}>
            <ErrorBoundary FallbackComponent={ErrorFallback}>
                <AuthProvider rayfinAuthService={rayfinAuthService}>
                    <AuthGate>
                        <App />
                    </AuthGate>
                </AuthProvider>
            </ErrorBoundary>
        </ThemeContext.Provider>
    );
}

const root: ReactRoot = createRoot(document.getElementById('root')!);

root.render(<Root />);

void bootstrapLanguage().then(() => {
    // Reconcile the existing tree with the loaded strings; do not remount auth or app state.
    root.render(<Root />);
});
