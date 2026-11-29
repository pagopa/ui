"use client"

import { enUS, it } from "react-day-picker/locale"

/**
 * Italian day grid, ready to pass as `calendarLocale`. Exported so a consumer
 * can theme a tree in Italian without adding `react-day-picker` to its own
 * manifest: the library depends on it, the consumer does not.
 */
export const itCalendarLocale = it

/**
 * English day grid, ready to pass as `calendarLocale`. Exported so a consumer
 * can theme a tree in English without adding `react-day-picker` to its own
 * manifest: the library depends on it, the consumer does not.
 */
export const enUSCalendarLocale = enUS
