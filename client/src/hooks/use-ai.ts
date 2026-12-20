import { refreshMeals } from "@/components/meals";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { z } from "zod";

type AnalyzeCaloriesInput = z.infer<typeof api.ai.analyzeCalories.input>;
type GeneratePlanInput = z.infer<typeof api.ai.generatePlan.input>;
type EnforceWorkoutInput = z.infer<typeof api.ai.enforceWorkout.input>;
type IntegrateMusicInput = z.infer<typeof api.ai.integrateMusic.input>;
type MotivateSkipInput = z.infer<typeof api.ai.motivateSkip.input>;
type ScheduleReminderInput = z.infer<typeof api.ai.scheduleReminder.input>;
type AnalyzePhotoInput = z.infer<typeof api.ai.analyzePhoto.input>;

export function useAnalyzeCalories() {
  return useMutation({
    mutationFn: async (data: AnalyzeCaloriesInput) => {
      const res = await fetch(api.ai.analyzeCalories.path, {
        method: api.ai.analyzeCalories.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to analyze calories");
      return api.ai.analyzeCalories.responses[200].parse(await res.json());
    },
  });
}

export function useGeneratePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: GeneratePlanInput) => {
      const res = await fetch(api.ai.generatePlan.path, {
        method: api.ai.generatePlan.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to generate plan");
      return api.ai.generatePlan.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      // Invalidate user to fetch the newly generated workout plan
      queryClient.invalidateQueries({ queryKey: [api.users.get.path] });
    }
  });
}

export function useEnforceWorkout() {
  return useMutation({
    mutationFn: async (data: EnforceWorkoutInput) => {
      const res = await fetch(api.ai.enforceWorkout.path, {
        method: api.ai.enforceWorkout.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to enforce workout");
      return api.ai.enforceWorkout.responses[200].parse(await res.json());
    },
  });
}

export function useCompleteWorkout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: z.infer<typeof api.workouts.complete.input>) => {
      const res = await fetch(api.workouts.complete.path, {
        method: api.workouts.complete.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to record workout");
      return api.workouts.complete.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.users.get.path] });
      queryClient.invalidateQueries({ queryKey: [api.ai.getWorkoutSummaries.path] });
    },
  });
}

export function useIntegrateMusic() {
  return useMutation({
    mutationFn: async (data: IntegrateMusicInput) => {
      const res = await fetch(api.ai.integrateMusic.path, {
        method: api.ai.integrateMusic.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to integrate music");
      return api.ai.integrateMusic.responses[200].parse(await res.json());
    },
  });
}

export function useMotivateSkip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: MotivateSkipInput) => {
      const res = await fetch(api.ai.motivateSkip.path, {
        method: api.ai.motivateSkip.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to motivate skip");
      return api.ai.motivateSkip.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      // Invalidate to update streak if it changed
      queryClient.invalidateQueries({ queryKey: [api.users.get.path] });
    }
  });
}

export function useScheduleReminder() {
  return useMutation({
    mutationFn: async (data: ScheduleReminderInput) => {
      const res = await fetch(api.ai.scheduleReminder.path, {
        method: api.ai.scheduleReminder.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to schedule reminder");
      return api.ai.scheduleReminder.responses[200].parse(await res.json());
    },
  });
}

export function useAnalyzePhoto() {
  return useMutation({
    onSuccess: () => { void refreshMeals(); },
    mutationFn: async (data: AnalyzePhotoInput) => {
      const res = await fetch(api.ai.analyzePhoto.path, {
        method: api.ai.analyzePhoto.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = new Error("Failed to analyze photo") as any;
        err.status = res.status;
        throw err;
      }
      return api.ai.analyzePhoto.responses[200].parse(await res.json());
    },
  });
}

export function useSummarizeWorkout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: z.infer<typeof api.ai.summarizeWorkout.input>) => {
      const res = await fetch(api.ai.summarizeWorkout.path, {
        method: api.ai.summarizeWorkout.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to summarize workout");
      return api.ai.summarizeWorkout.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.users.get.path] });
      queryClient.invalidateQueries({ queryKey: [api.ai.getWorkoutSummaries.path] });
    },
  });
}

export function useWorkoutSummaries() {
  return useQuery({
    queryKey: [api.ai.getWorkoutSummaries.path],
    queryFn: async () => {
      const res = await fetch(api.ai.getWorkoutSummaries.path);
      if (!res.ok) throw new Error("Failed to fetch summaries");
      return api.ai.getWorkoutSummaries.responses[200].parse(await res.json());
    },
    staleTime: 1000 * 60,
  });
}

export function useGuideExercise(exerciseName: string) {
  return useQuery({
    queryKey: [api.ai.guideExercise.path, exerciseName],
    queryFn: async () => {
      if (!exerciseName) return null;
      const params = new URLSearchParams({ exerciseName });
      const url = `${api.ai.guideExercise.path}?${params.toString()}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch guide");
      return api.ai.guideExercise.responses[200].parse(await res.json());
    },
    enabled: !!exerciseName,
    staleTime: 1000 * 60 * 5,
  });
}
