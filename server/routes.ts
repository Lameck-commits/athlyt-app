import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { session, rateLimit } from "./session";
import { registerAuth } from "./auth";
import { parseMeal } from "./nutrition";
import { registerMeals } from "./meals";
import { registerFeed } from "./feed";
import { db } from "./db";
import { meals } from "@shared/schema";
import { dateKey, timeZoneOf, currentStreak, nextStreak, weekdayOf, addDays } from "./streak";
import { GoogleGenerativeAI } from "@google/generative-ai";

function publicUser<T extends { passwordHash: string | null }>({ passwordHash, ...user }: T) {
  return { ...user, hasPassword: !!passwordHash };
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Initialize Gemini
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");
  const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" });
  const visionModel = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" });
  registerAuth(app);
  app.use("/api", session);
  registerMeals(app);
  registerFeed(app);
  // Every AI endpoint costs money, so all are limited except the plain list of past summaries.
  const aiLimit = rateLimit("ai", 60, 60 * 60 * 1000);
  app.use("/api/ai", (req, res, next) => (req.path === "/workout-summaries" ? next() : aiLimit(req, res, next)));

  app.get(api.users.get.path, async (req, res) => {
    const user = await storage.getUser(res.locals.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    const zone = timeZoneOf(req.headers.cookie);
    res.json(publicUser({ ...user, streak: currentStreak(user, dateKey(zone), zone) }));
  });

  app.patch(api.users.update.path, async (req, res) => {
    try {
      const userId: number = res.locals.userId;
      const input = api.users.update.input.parse(req.body);
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const updatedUser = await storage.updateUser(userId, input);
      const zone = timeZoneOf(req.headers.cookie);
      res.json(publicUser({ ...updatedUser, streak: currentStreak(updatedUser, dateKey(zone), zone) }));
    } catch (err) {
      if ((err as any)?.code === "23505" || (err as any)?.cause?.code === "23505") {
        return res.status(409).json({ message: "That name is taken." });
      }
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.analyzeCalories.path, async (req, res) => {
    try {
      const { photoData } = api.ai.analyzeCalories.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const calories = photoData.calories || 0;
      const protein = photoData.protein || 0;
      const goals = (user.goals || { caloriesDaily: 2500, proteinTarget: 150 }) as any;
      
      let feedback = [];
      if (calories > goals.caloriesDaily * 0.3) {
        feedback.push("That's a lot of calories – reduce portion or swap for veggies.");
      }
      if (protein < goals.proteinTarget * 0.2) {
        feedback.push(`You're low on protein (${protein}g vs target). Add chicken or eggs.`);
      }

      let finalFeedback = "";
      if (user.coachMode === 'Strict') {
        finalFeedback = "No excuses: " + feedback.join(" ");
      } else if (user.coachMode === 'Emotional') {
        finalFeedback = "You've got this – let's adjust: " + feedback.join(" ");
      } else {
        finalFeedback = "Analysis: " + feedback.join(" ");
      }

      res.json({ feedback: finalFeedback });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.generatePlan.path, async (req, res) => {
    try {
      const parsed = api.ai.generatePlan.input.parse(req.body);
      const chosenDays = parsed.days ? Array.from(new Set(parsed.days)) : undefined;
      const daysPerWeek = chosenDays ? chosenDays.length : parsed.daysPerWeek;
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const exercises_db: Record<string, Record<string, string[]>> = {
        'beginner': {
          'Push': ['Push-ups', 'Dumbbell Shoulder Press', 'Tricep Dips (bench)', 'Incline Push-ups'],
          'Pull': ['Inverted Rows', 'Dumbbell Rows', 'Bicep Curls', 'Face Pulls'],
          'Legs': ['Bodyweight Squats', 'Lunges', 'Glute Bridges', 'Calf Raises'],
          'Full Body': ['Squats', 'Push-ups', 'Plank', 'Burpees']
        },
        'intermediate': {
          'Push': ['Bench Press', 'Overhead Press', 'Dips', 'Lateral Raises', 'Tricep Extensions'],
          'Pull': ['Pull-ups or Assisted', 'Barbell Rows', 'Deadlifts (conventional)', 'Hammer Curls'],
          'Legs': ['Back Squats', 'Romanian Deadlifts', 'Leg Press', 'Walking Lunges', 'Calf Raises']
        }
      };
      
      const level_ex = exercises_db[user.level] || exercises_db['beginner'];
      const split_type = 'push-pull-legs'; 
      
      let weekly_focus: string[] = [];
      if (split_type === 'push-pull-legs') {
        weekly_focus = ['Push', 'Pull', 'Legs', 'Push', 'Pull'].slice(0, daysPerWeek);
      } else {
        weekly_focus = Array(daysPerWeek).fill('Full Body');
      }

      const plan: Record<string, any> = {};
      const zone = timeZoneOf(req.headers.cookie);
      const todayKey = dateKey(zone);
      
      for (let i = 0; i < daysPerWeek; i++) {
        const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
        const dayName = chosenDays ? [...chosenDays].sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b))[i] : weekdayOf(addDays(todayKey, i));
        const focus = weekly_focus[i];
        
        const available = level_ex[focus] || [];
        const selected = [...available].sort(() => 0.5 - Math.random()).slice(0, Math.min(5, available.length));
        
        plan[dayName] = {
          focus,
          exercises: selected,
          sets_reps: user.goals?.type === 'bulk' ? '3-4 sets of 8-12 reps' : '3 sets of 12-15 reps + 20 min cardio'
        };
      }

      // Settle past days under the old plan so a new plan can't rewrite them.
      const yesterday = addDays(todayKey, -1);
      const settle = user.lastWorkoutDate && user.lastWorkoutDate < yesterday
        ? { streak: currentStreak(user, yesterday, zone), lastWorkoutDate: yesterday }
        : {};
      await storage.updateUser(userId, { workoutPlan: plan, ...settle });
      res.json({ plan });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.enforceWorkout.path, async (req, res) => {
    try {
      const { proposedFocus } = api.ai.enforceWorkout.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const today = new Date().toLocaleDateString('en-US', { weekday: 'long' });
      const plan = user.workoutPlan as Record<string, any> || {};
      const today_plan = plan[today] || { focus: 'Rest', exercises: [], sets_reps: '' };
      
      let feedback = "";
      if (proposedFocus && proposedFocus.toLowerCase() !== today_plan.focus.toLowerCase()) {
        if (user.coachMode === 'Strict') {
          feedback = `Today is ${today_plan.focus} day. No switching — stick to the plan or reset progress.`;
        } else if (user.coachMode === 'Emotional') {
          feedback = `I know you want ${proposedFocus}, but ${today_plan.focus} is what builds you stronger right now. Let's crush it together.`;
        } else {
          feedback = `Proposed ${proposedFocus} instead of ${today_plan.focus}. Reason? (injury/busy/preference?) We can adjust if needed.`;
        }
      } else {
        feedback = `Perfect — today's focus: ${today_plan.focus}. Exercises: ${today_plan.exercises.join(', ')}. ${today_plan.sets_reps}`;
      }

      res.json({ feedback });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.workouts.complete.path, async (req, res) => {
    try {
      api.workouts.complete.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const zone = timeZoneOf(req.headers.cookie);
      const today = dateKey(zone);
      const result = nextStreak(user, today, zone);

      if (!result.alreadyLogged) {
        await storage.updateUser(userId, {
          streak: result.streak,
          lastWorkout: new Date(),
          lastWorkoutDate: today,
        });
      }

      res.json({
        streak: result.streak,
        feedback: result.alreadyLogged
          ? `Today's workout is already logged.`
          : `Workout logged for ${today}.`,
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.get(api.ai.guideExercise.path, async (req, res) => {
    try {
      const query: { exerciseName?: string } = api.ai.guideExercise.input?.parse(req.query) ?? {};
      const rawInput = String(query.exerciseName || "push-up").trim();

      const prompt = `The user searched for an exercise: "${rawInput}". Even if there are spelling mistakes, extra spaces, or unusual formatting, identify the most likely fitness exercise they mean.

Return ONLY a valid JSON object (no markdown, no explanation):
{
  "exerciseName": "Correct full exercise name",
  "steps": [
    "Step 1: ...",
    "Step 2: ...",
    "Step 3: ...",
    "Step 4: ...",
    "Step 5: ..."
  ],
  "tips": [
    "Coaching tip 1",
    "Coaching tip 2",
    "Coaching tip 3"
  ],
  "muscles": ["Primary muscle", "Secondary muscle", "Tertiary muscle"],
  "animationKey": "one of exactly: squat, push_up, curl, press, row, lunge, bridge, dip, raise, default"
}

Animation key guide:
- squat: squats, leg press, box jumps, sumo squat
- push_up: push-ups, chest press, bench press, chest fly
- curl: bicep curls, hammer curls, concentration curls
- press: shoulder press, overhead press, military press
- row: rows, lat pulldown, pull-ups, chin-ups, face pulls
- lunge: lunges, step-ups, Bulgarian split squat
- bridge: glute bridge, hip thrust, donkey kicks
- dip: tricep dips, skull crushers, tricep pushdown
- raise: calf raises, lateral raises, front raises, Arnold press
- default: any other exercise

Return ONLY the JSON. No markdown fences.`;

      const result = await model.generateContent(prompt);
      const raw = result.response.text();

      const first = raw.indexOf("{");
      const last = raw.lastIndexOf("}");
      if (first === -1 || last === -1) throw new Error("No JSON in guide response");
      const parsed = JSON.parse(raw.slice(first, last + 1));

      res.json({
        exerciseName: parsed.exerciseName || rawInput,
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        tips: Array.isArray(parsed.tips) ? parsed.tips : [],
        muscles: Array.isArray(parsed.muscles) ? parsed.muscles : [],
        animationKey: parsed.animationKey || "default",
      });
    } catch (err) {
      console.error("Guide error:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.integrateMusic.path, async (req, res) => {
    try {
      const { platform, workoutIntensity } = api.ai.integrateMusic.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const playlists: Record<string, string[]> = {
          'high': ['Track1 - High Energy', 'Track2 - Pump Up'],
          'low': ['Track3 - Chill', 'Track4 - Recovery']
      };
      
      const playlist = playlists[workoutIntensity] || [];
      await storage.updateUser(userId, { playlist });
      
      res.json({ feedback: `Playing ${platform} playlist: ${playlist.join(', ')}. Updated for intensity.`, playlist });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.motivateSkip.path, async (req, res) => {
    try {
      const { reason } = api.ai.motivateSkip.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const zone = timeZoneOf(req.headers.cookie);
      const streak = currentStreak(user, dateKey(zone), zone);
      let feedback = "";
      
      if (streak === 0) {
        if (reason === 'excuse') {
            if (user.coachMode === 'Strict') feedback = "Excuses won't build strength. Get back now.";
            else if (user.coachMode === 'Emotional') feedback = "Turn that into fuel – show what you're made of.";
            else feedback = "Pattern detected: Adjust plan to avoid skips?";
        } else if (reason === 'breakup') {
            feedback = "Show them what they lost – hit the gym hard.";
        } else if (reason === 'stress') {
            feedback = "Gym is your release: Lift it out.";
        } else {
            feedback = "Get back to the gym.";
        }
      } else {
        feedback = `Your current streak is ${streak}. Get back to training to extend it.`;
      }

      res.json({ feedback, streak });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.scheduleReminder.path, async (req, res) => {
    try {
      const { workoutTime } = api.ai.scheduleReminder.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const freeSlots = ["18:00", "19:30"];
      const time = workoutTime || freeSlots[Math.floor(Math.random() * freeSlots.length)];
      
      res.json({ feedback: `Reminder set for ${time}: Workout time. Calendar clear.` });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      throw err;
    }
  });

  app.post(api.ai.analyzePhoto.path, async (req, res) => {
    try {
      const { image } = api.ai.analyzePhoto.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      // Gemini Vision Prompt — globally inclusive of all cuisines
      const prompt = `You are a world-class nutritionist with deep knowledge of cuisines from every country, including East African dishes like ugali, sukuma wiki, nyama choma, githeri, chapati, mandazi, pilau, mukimo, matumbo, maharagwe, nduma, and other Kenyan/African staples, as well as Asian, Middle Eastern, Latin American, European and all other regional foods.

Analyze this food photo carefully:
1. Identify ALL visible food items — including local, traditional, or regional dishes. If you recognize a dish by appearance even without a label, name it properly.
2. Estimate realistic portion sizes based on what is visible.
3. Calculate nutritional values using standard food databases, adjusted for regional ingredients.
4. Output ONLY a valid JSON object — no markdown, no explanation, just JSON:

{
  "items": [
    {"food": "ugali", "portion": "300g", "calories": 330, "protein": 6, "carbs": 72, "fat": 1},
    {"food": "sukuma wiki", "portion": "100g", "calories": 45, "protein": 3, "carbs": 8, "fat": 1}
  ],
  "total_calories": 375,
  "total_protein": 9,
  "total_carbs": 80,
  "total_fat": 2
}

If the photo shows no food or drink, return {"items": []}. Never invent food.`;

      // Detect mime type from data URL prefix
      const mimeMatch = image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9+.-]+);base64,/);
      const mimeType = (mimeMatch?.[1] || "image/jpeg") as any;
      const base64Data = image.includes(",") ? image.split(",")[1] : image;

      // Retry up to 3 times on transient errors (503, 429, etc.)
      let visionResult: any;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          visionResult = await visionModel.generateContent([
            { inlineData: { data: base64Data, mimeType } },
            { text: prompt },
          ]);
          break;
        } catch (retryErr: any) {
          const is503 = retryErr?.status === 503 || retryErr?.message?.includes("503");
          const is429 = retryErr?.status === 429 || retryErr?.message?.includes("429");
          if (is429) {
            return res.status(429).json({ message: "RATE_LIMIT", code: "rate_limit" });
          }
          if (is503 && attempt < 3) {
            await new Promise(r => setTimeout(r, attempt * 1500));
          } else {
            throw retryErr;
          }
        }
      }

      const responseText = visionResult.response.text();

      const nutrition = parseMeal(responseText);
      if (!nutrition) return res.status(422).json({ message: "No food found in that photo." });

      const goals = (user.goals || { caloriesDaily: 2500, proteinTarget: 150 }) as any;
      let feedback = [];
      
      const { calories: total_cal, protein: total_protein } = nutrition;

      if (total_cal > goals.caloriesDaily * 0.4) {
        feedback.push(`High calories (${total_cal} kcal) – consider lighter options next time.`);
      }
      if (total_protein < goals.proteinTarget * 0.25) {
        feedback.push(`Protein low (${total_protein}g) – you're short; add eggs, chicken, or shake.`);
      }

      const tone_prefix = user.coachMode === 'Strict' ? "No excuses: " : (user.coachMode === 'Emotional' ? "You've got this – let's optimize: " : "");
      const full_feedback = feedback.length > 0 ? tone_prefix + feedback.join(" ") : "Solid meal – on track!";

      // Saved here so the meal is kept even if the user leaves the screen.
      await db.insert(meals).values({ ...nutrition, food: nutrition.food.slice(0, 300), userId });
      res.json({ ...nutrition, feedback: full_feedback });
    } catch (err) {
      console.error("Vision Analysis Error:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      res.status(500).json({ message: "AI Analysis failed" });
    }
  });

  // ── Workout Summary (AI-powered) ──
  app.post(api.ai.summarizeWorkout.path, async (req, res) => {
    try {
      const { focus, exercises, durationMins, energyLevel } = api.ai.summarizeWorkout.input.parse(req.body);
      const userId: number = res.locals.userId;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const exerciseList = exercises.map((e, i) =>
        `${i + 1}. ${e.name} — ${e.sets} sets × ${e.reps} reps${e.weight ? ` @ ${e.weight}` : ""}${e.notes ? ` (${e.notes})` : ""}`
      ).join("\n");

      const prompt = `You are an elite personal trainer and sports scientist. Analyze this completed workout session and provide personalized insights.

Athlete Profile:
- Level: ${user.level}
- Goal: ${user.goals?.type || "general fitness"} 
- Coach Mode: ${user.coachMode}
- Current Streak: ${currentStreak(user, dateKey(timeZoneOf(req.headers.cookie)), timeZoneOf(req.headers.cookie))} days

Workout Completed:
- Focus: ${focus}
- Duration: ${durationMins ? `${durationMins} minutes` : "not recorded"}
- Energy Level (self-rated): ${energyLevel ? `${energyLevel}/5` : "not rated"}
- Exercises:
${exerciseList}

Provide a JSON response (no markdown, no fences):
{
  "score": <number 0-100 reflecting workout quality, volume, and consistency with their goal>,
  "insights": "<2-3 sentence paragraph: what they did well, performance patterns, body analysis based on exercises>",
  "highlights": ["<specific positive achievement 1>", "<specific positive achievement 2>", "<specific positive achievement 3>"],
  "recommendations": ["<actionable next-session tip 1>", "<progressive overload or technique tip 2>", "<recovery or nutrition tip aligned to their goal 3>"]
}

Be specific, motivating but honest. Use the coach mode tone: ${user.coachMode === 'Strict' ? 'direct and no-nonsense' : user.coachMode === 'Emotional' ? 'warm and encouraging' : 'balanced and strategic'}.`;

      const result = await model.generateContent(prompt);
      const raw = result.response.text();
      const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const first = stripped.indexOf("{");
      const last  = stripped.lastIndexOf("}");
      if (first === -1 || last === -1) throw new Error("No JSON in AI response");
      const parsed = JSON.parse(stripped.slice(first, last + 1));

       const zone = timeZoneOf(req.headers.cookie);
      const today = dateKey(zone);
      const saved = await storage.createWorkoutSummary({
        userId,
        date: today,
        focus,
        exercises,
        durationMins: durationMins ?? null,
        energyLevel: energyLevel ?? null,
        score: parsed.score ?? null,
        insights: parsed.insights ?? null,
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      });
       const streakResult = nextStreak(user, today, zone);
       if (!streakResult.alreadyLogged) {
         await storage.updateUser(userId, {
           streak: streakResult.streak,
           lastWorkout: new Date(),
           lastWorkoutDate: today,
         });
       }

      res.json({
        score: parsed.score ?? 0,
        insights: parsed.insights ?? "",
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        summaryId: saved.id,
         streak: streakResult.streak,
      });
    } catch (err) {
      console.error("Summarize workout error:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.map(String).join('.') });
      }
      res.status(500).json({ message: "Failed to generate summary" });
    }
  });

  app.get(api.ai.getWorkoutSummaries.path, async (req, res) => {
    try {
      const userId: number = res.locals.userId;
      const summaries = await storage.getWorkoutSummaries(userId, 10);
      res.json(summaries.map(s => ({
        ...s,
        createdAt: s.createdAt?.toISOString() ?? null,
      })));
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch summaries" });
    }
  });

  return httpServer;
}