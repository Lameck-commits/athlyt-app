import { z } from "zod";

const amount = z.coerce.number().finite().min(0).max(10000);
const meal = z.object({
  items: z.array(z.object({ food: z.string().min(1), calories: amount, protein: amount, carbs: amount, fat: amount })),
});

// Validates the model's reply and adds up totals ourselves. Returns null if no food was found.
export function parseMeal(reply: string) {
  const text = reply.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const { items } = meal.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
  if (!items.length) return null;
  const sum = (key: "calories" | "protein" | "carbs" | "fat") => Math.round(items.reduce((n, i) => n + i[key], 0));
  return {
    food: items.map((i) => i.food).join(", "),
    calories: sum("calories"), protein: sum("protein"), carbs: sum("carbs"), fat: sum("fat"),
  };
}
