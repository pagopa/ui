"use client"

import { enUS, it } from "react-day-picker/locale"

import type { CalendarLocale } from "@/components/primitives/calendar"

/**
 * Italian day grid, ready to pass as `calendarLocale`. Exported so a consumer
 * can theme a tree in Italian without adding `react-day-picker` to its own
 * manifest: the library depends on it, the consumer does not.
 */
export const itCalendarLocale: CalendarLocale = it

/**
 * English day grid, ready to pass as `calendarLocale`. Exported so a consumer
 * can theme a tree in English without adding `react-day-picker` to its own
 * manifest: the library depends on it, the consumer does not.
 */
export const enUSCalendarLocale: CalendarLocale = enUS
