// What the administrator's dashboard (src/admin, a file of its own that only administrators load) borrows from the main file, so that nothing is loaded twice.
// vite.admin.ts turns an import of these into `window.__dorfKit`. Something new the dashboard needs has to be added here, or tools/check-dash.mjs fails.
import * as React from 'react'; import * as jsx from 'react/jsx-runtime'; import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, clock, episodeCode, images } from '@dorf/core';
import { useClient, useSession } from './lib/session'; import { usePageMood } from './lib/mood'; import { setClassic } from './lib/host'; import { eventTarget, focused, overlay } from './lib/shadow'; import { land } from './lib/remote'; import { usePrefs } from './lib/prefs';
import { Avatar } from './components/nav'; import { Dialog, Empty, Img, Select, Spinner, cx, toast, useDismiss } from './components/ui';
export { useClient, useSession, usePageMood, setClassic, eventTarget, focused, overlay, land, usePrefs, Avatar, Dialog, Empty, Img, Select, Spinner, cx, toast, useDismiss };
export function lend() {
  (window as unknown as { __dorfKit: object }).__dorfKit = { react: React, jsx, dom: { createPortal }, router: { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams }, query: { useQuery, useQueryClient }, core: { ApiError, clock, episodeCode, images },
    kit: { useClient, useSession, usePageMood, setClassic, eventTarget, focused, overlay, land, usePrefs, Avatar, Dialog, Empty, Img, Select, Spinner, cx, toast, useDismiss } };
}
