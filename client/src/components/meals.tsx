import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";

export type SavedMeal = { id: number; food: string; calories: number; protein: number; carbs: number; fat: number; eatenAt: string };
type Values = Pick<SavedMeal, "food" | "calories" | "protein" | "carbs" | "fat">;
const KEY = ["/api/meals"];
export const refreshMeals = () => queryClient.invalidateQueries({ queryKey: KEY });

export async function mealRequest(method: string, path = "", body?: object) {
  const res = await fetch(`/api/meals${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Meal request failed");
  return res.json();
}

// Moves meals saved on this device by the old version into the account, once.
let importing: Promise<void> | null = null;
async function importLocal() {
  const KEY_OLD = "athlyt-daily-meals";
  let old: any[] = [];
  try { old = JSON.parse(localStorage.getItem(KEY_OLD) || "[]"); } catch { return; }
  while (old.length) {
    const m = old[0];
    await mealRequest("POST", "", { food: m.food, calories: m.calories, protein: m.protein, carbs: 0, fat: 0, eatenAt: m.timestamp });
    old.shift();
    localStorage.setItem(KEY_OLD, JSON.stringify(old));
  }
}

export function useMeals() {
  useEffect(() => {
    importing ??= importLocal().then(() => { void refreshMeals(); }).catch(() => { importing = null; });
  }, []);
  return useQuery<SavedMeal[]>({ queryKey: KEY, queryFn: () => mealRequest("GET") });
}

export function MealList({ meals, onError }: { meals: SavedMeal[]; onError: (m: string) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState<Record<keyof Values, string>>({ food: "", calories: "", protein: "", carbs: "", fat: "" });

  const run = async (action: Promise<unknown>) => {
    try {
      await action;
      setEditing(null);
      await refreshMeals();
    } catch {
      onError("Couldn’t save that change. Check the values and your connection.");
    }
  };
  const edit = (m: SavedMeal) => {
    setEditing(m.id);
    setForm({ food: m.food, calories: String(m.calories), protein: String(m.protein), carbs: String(m.carbs), fat: String(m.fat) });
  };
  const save = (id: number) => {
    if (Object.values(form).some((v) => !v.trim())) return onError("Fill in every field.");
    void run(mealRequest("PATCH", `/${id}`, {
      food: form.food, calories: Number(form.calories), protein: Number(form.protein), carbs: Number(form.carbs), fat: Number(form.fat),
    }));
  };

  return (
    <div className="mt-2 max-h-48 space-y-1 overflow-y-auto border-t border-border pt-2 text-xs">
      {meals.map((m) => editing === m.id ? (
        <div key={m.id} className="space-y-1">
          {(Object.keys(form) as (keyof Values)[]).map((k) => (
            <label key={k} className="flex items-center gap-2 capitalize text-muted-foreground">
              <span className="w-16">{k}</span>
              <input className="flex-1 rounded border border-border bg-muted px-2 py-1 text-foreground" type={k === "food" ? "text" : "number"} min="0"
                value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </label>
          ))}
          <button className="mr-3 font-bold text-primary" onClick={() => save(m.id)}>Save</button>
          <button className="text-muted-foreground" onClick={() => setEditing(null)}>Cancel</button>
        </div>
      ) : (
        <div key={m.id} className="flex items-center gap-2">
          <span className="flex-1 truncate text-foreground">{m.food}</span>
          <span className="font-bold text-primary">{m.calories} kcal</span>
          <button className="px-1 text-muted-foreground" onClick={() => edit(m)}>Edit</button>
          <button className="px-1 text-destructive" onClick={() => { void run(mealRequest("DELETE", `/${m.id}`)); }}>Delete</button>
        </div>
      ))}
    </div>
  );
}
