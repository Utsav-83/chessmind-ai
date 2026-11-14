"use client";
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
export default function LearningPage() { const [profile, setProfile] = useState<components["schemas"]["Profile"] | null>(null); useEffect(() => { api<components["schemas"]["Profile"]>("/api/v1/learning/profile").then(setProfile).catch(() => setProfile(null)); }, []); return <><h1 className="text-4xl font-bold">Learning</h1><section className="mt-8 rounded-xl border bg-white p-6"><h2 className="text-xl font-semibold">Your learning profile</h2><p className="mt-2 text-slate-600">{profile ? `${Object.keys(profile.theme_stats_json).length} themes tracked` : "Your progress will appear here."}</p></section></>; }
