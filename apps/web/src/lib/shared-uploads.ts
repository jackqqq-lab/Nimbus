"use client";

import { createContext, useContext } from "react";
import type { Uploads } from "@/lib/uploads";

/** Upload dipegang Shell supaya tetap berjalan saat pindah halaman. */
export const UploadsContext = createContext<Uploads | null>(null);
export const useSharedUploads = () => useContext(UploadsContext)!;
