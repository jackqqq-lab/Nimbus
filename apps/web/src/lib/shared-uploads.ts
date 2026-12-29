"use client";

import { createContext, useContext } from "react";
import type { Uploads } from "@/lib/uploads";

/** Uploads are held by Shell so they keep running when navigating between pages. */
export const UploadsContext = createContext<Uploads | null>(null);
export const useSharedUploads = () => useContext(UploadsContext)!;
