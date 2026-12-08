import { describe, expect, it } from "vitest";
import vectors from "../contract/mapping.vectors.json";
import { resolveAppUser, type AppUserStore, type ClerkProfile, type NewAppUser } from "../src/core/index.js";

interface Row {
  id: string;
  clerkId: string | null;
  email: string;
  name?: string | null;
}

function memoryStore(rows: Row[], raceWinner?: Row) {
  let counter = 0;
  const store: AppUserStore<Row> = {
    findByClerkId: async (clerkId) => rows.find((row) => row.clerkId === clerkId) ?? null,
    findByEmail: async (email) => rows.find((row) => row.email.toLowerCase() === email.toLowerCase()) ?? null,
    clerkIdOf: (user) => user.clerkId,
    linkClerkId: async (user, clerkId) => {
      user.clerkId = clerkId;
      return user;
    },
    create: async (input: NewAppUser) => {
      if (raceWinner) {
        rows.push({ ...raceWinner });
        throw new Error("unique constraint failed");
      }
      const row: Row = { id: `new-${++counter}`, clerkId: input.clerkId, email: input.email, name: input.name };
      rows.push(row);
      return row;
    },
  };
  return store;
}

describe("contract section 3: mapping a Clerk user to the app user", () => {
  for (const c of vectors.cases) {
    it(c.name, async () => {
      const rows: Row[] = c.users.map((user) => ({ ...user }));
      const raceWinner = "raceWinner" in c ? (c.raceWinner as Row) : undefined;
      const store = memoryStore(rows, raceWinner);
      let asked = 0;
      const getProfile = async (): Promise<ClerkProfile> => {
        asked += 1;
        if (!c.profile) throw new Error("Clerk must not be asked in this case");
        return c.profile;
      };

      const result = await resolveAppUser(c.clerkId, getProfile, store);
      const want = c.expect as Record<string, unknown>;

      expect(result.kind).toBe(want.kind);
      expect(asked > 0).toBe(want.profileAsked);
      expect(rows.length).toBe(want.rowCount);
      if (result.kind === "user") {
        expect(result.via).toBe(want.via);
        if (want.userId) expect(result.user.id).toBe(want.userId);
        if (want.createdWith) expect(result.user).toMatchObject(want.createdWith as object);
      } else {
        expect(result.reason).toBe(want.reason);
      }
      if ("clerkIdAfter" in want) expect(rows[0]?.clerkId ?? null).toBe(want.clerkIdAfter);
    });
  }
});
