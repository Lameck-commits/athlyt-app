import { z } from 'zod';
import { insertUserSchema, users } from './schema';

export const errorSchemas = {
  validation: z.object({ message: z.string(), field: z.string().optional() }),
  notFound: z.object({ message: z.string() }),
  internal: z.object({ message: z.string() }),
};

export const api = {
  workouts: {
    complete: {
      method: 'POST' as const,
      path: '/api/workouts/complete' as const,
      input: z.object({
        userId: z.coerce.number(),
        completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
      responses: {
        200: z.object({ feedback: z.string(), streak: z.coerce.number() }),
        404: errorSchemas.notFound,
      },
    },
  },
  users: {
    create: {
      method: 'POST' as const,
      path: '/api/users' as const,
      input: insertUserSchema,
      responses: {
        201: z.custom<typeof users.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/users/:id' as const,
      responses: {
        200: z.custom<typeof users.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/users/:id' as const,
      input: z.object({
        username: z.string().trim().min(2).max(40).optional(),
        coachMode: z.enum(['Strict', 'Strategic', 'Emotional', 'Hybrid']).optional(),
        level: z.enum(['beginner', 'intermediate']).optional(),
        goals: z.object({
          type: z.enum(['bulk', 'cut', 'maintain']),
          caloriesDaily: z.number().int().min(1200).max(10000),
          proteinTarget: z.number().int().min(20).max(500),
        }).optional(),
      }),
      responses: {
        200: z.custom<typeof users.$inferSelect>(),
        400: errorSchemas.validation,
        404: errorSchemas.notFound,
      },
    },
  },
  ai: {
    analyzeCalories: {
      method: 'POST' as const,
      path: '/api/ai/analyze-calories' as const,
      input: z.object({
        userId: z.coerce.number(),
        photoData: z.object({
          food: z.string(),
          calories: z.coerce.number(),
          protein: z.coerce.number(),
        })
      }),
      responses: {
        200: z.object({ feedback: z.string() }),
        404: errorSchemas.notFound,
      }
    },
    generatePlan: {
      method: 'POST' as const,
      path: '/api/ai/generate-plan' as const,
      input: z.object({ userId: z.coerce.number(), daysPerWeek: z.coerce.number().int().min(1).max(5).default(5),
        days: z.array(z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])).min(1).max(5).optional() }),
      responses: {
        200: z.object({ 
          plan: z.record(z.string(), z.object({ 
            focus: z.string(), 
            exercises: z.array(z.string()), 
            sets_reps: z.string() 
          })) 
        }),
        404: errorSchemas.notFound,
      }
    },
    enforceWorkout: {
      method: 'POST' as const,
      path: '/api/ai/enforce-workout' as const,
      input: z.object({ userId: z.coerce.number(), proposedFocus: z.string().optional() }),
      responses: {
        200: z.object({ feedback: z.string() }),
        404: errorSchemas.notFound,
      }
    },
    guideExercise: {
      method: 'GET' as const,
      path: '/api/ai/guide-exercise' as const,
      input: z.object({ exerciseName: z.string().max(80) }).optional(),
      responses: {
        200: z.object({
          exerciseName: z.string(),
          steps: z.array(z.string()),
          tips: z.array(z.string()),
          muscles: z.array(z.string()),
          animationKey: z.string(),
        }),
      }
    },
    integrateMusic: {
      method: 'POST' as const,
      path: '/api/ai/integrate-music' as const,
      input: z.object({ userId: z.coerce.number(), platform: z.string().default('Spotify'), workoutIntensity: z.string().default('high') }),
      responses: {
        200: z.object({ feedback: z.string(), playlist: z.array(z.string()) }),
        404: errorSchemas.notFound,
      }
    },
    motivateSkip: {
      method: 'POST' as const,
      path: '/api/ai/motivate-skip' as const,
      input: z.object({ userId: z.coerce.number(), reason: z.string() }),
      responses: {
        200: z.object({ feedback: z.string(), streak: z.coerce.number() }),
        404: errorSchemas.notFound,
      }
    },
    scheduleReminder: {
      method: 'POST' as const,
      path: '/api/ai/schedule-reminder' as const,
      input: z.object({ userId: z.coerce.number(), workoutTime: z.string().optional() }),
      responses: {
        200: z.object({ feedback: z.string() }),
        404: errorSchemas.notFound,
      }
    },
    analyzePhoto: {
      method: 'POST' as const,
      path: '/api/ai/analyze-photo' as const,
      input: z.object({
        userId: z.coerce.number(),
        image: z.string(),
      }),
      responses: {
        200: z.object({ 
          food: z.string(),
          calories: z.number(),
          protein: z.number(),
          carbs: z.number(),
          fat: z.number(),
          feedback: z.string()
        }),
        400: errorSchemas.validation,
        404: errorSchemas.notFound,
      }
    },
    summarizeWorkout: {
      method: 'POST' as const,
      path: '/api/ai/summarize-workout' as const,
      input: z.object({
        userId: z.coerce.number(),
        focus: z.string().max(80),
        exercises: z.array(z.object({
          name: z.string().max(80),
          sets: z.coerce.number(),
          reps: z.coerce.number(),
          weight: z.string().max(30).optional(),
          notes: z.string().max(300).optional(),
        })).max(30),
        durationMins: z.coerce.number().optional(),
        energyLevel: z.coerce.number().min(1).max(5).optional(),
      }),
      responses: {
        200: z.object({
          score: z.number(),
          insights: z.string(),
          highlights: z.array(z.string()),
          recommendations: z.array(z.string()),
          summaryId: z.number(),
          streak: z.number(),
        }),
        400: errorSchemas.validation,
        404: errorSchemas.notFound,
      }
    },
    getWorkoutSummaries: {
      method: 'GET' as const,
      path: '/api/ai/workout-summaries' as const,
      responses: {
        200: z.array(z.object({
          id: z.number(),
          date: z.string(),
          focus: z.string(),
          score: z.number().nullable(),
          insights: z.string().nullable(),
          highlights: z.array(z.string()).nullable(),
          recommendations: z.array(z.string()).nullable(),
          durationMins: z.number().nullable(),
          energyLevel: z.number().nullable(),
          exercises: z.array(z.object({
            name: z.string(),
            sets: z.number(),
            reps: z.number(),
            weight: z.string().optional(),
            notes: z.string().optional(),
          })),
          createdAt: z.string().nullable(),
        })),
        404: errorSchemas.notFound,
      }
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}