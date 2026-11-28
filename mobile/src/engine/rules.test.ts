import {
  MAX_PLAYERS_PER_TEAM,
  ScoringError,
  appendLegalBall,
  bowlerOptions,
  createMatch,
  maxOversPerBowler,
  startInnings,
} from "./index";
import type { Setup } from "./index";

describe("squad and bowler over quota rules", () => {
  it("computes max overs per bowler for <=5, 10, 20, and 50 over matches", () => {
    expect(MAX_PLAYERS_PER_TEAM).toBe(11);
    expect(maxOversPerBowler(1)).toBe(1);
    expect(maxOversPerBowler(5)).toBe(1);
    expect(maxOversPerBowler(10)).toBe(2);
    expect(maxOversPerBowler(20)).toBe(4);
    expect(maxOversPerBowler(50)).toBe(10);
  });

  it("bars a bowler who has completed their 1-over quota in a 5-over match", () => {
    const setup: Setup = {
      overs: 5,
      teams: [
        {
          id: "A",
          name: "North End",
          players: [
            { id: "a1", name: "Ali" },
            { id: "a2", name: "Bilal" },
          ],
          captain_id: "a1",
          wicket_keeper_id: "a2",
        },
        {
          id: "B",
          name: "South End",
          players: [
            { id: "b1", name: "Chitra" },
            { id: "b2", name: "Dev" },
            { id: "b3", name: "Esha" },
          ],
          captain_id: "b1",
          wicket_keeper_id: "b2",
        },
      ],
      toss_winner_team_id: "A",
      toss_decision: "bat",
    };

    let doc = startInnings(createMatch(setup), {
      innings_number: 1,
      batting_team_id: "A",
      bowling_team_id: "B",
      striker_id: "a1",
      non_striker_id: "a2",
      opening_bowler_id: "b1",
    });

    // Over 1 by b1 (6 legal dot balls)
    for (let i = 1; i <= 6; i += 1) {
      doc = appendLegalBall(doc, {
        clientUuid: `00000000-0000-4000-8000-00000000000${i}`,
        strikerId: "a1",
        nonStrikerId: "a2",
        bowlerId: "b1",
        runsBat: 0,
        extraType: null,
        extraRuns: 0,
        wicketType: null,
        dismissedId: null,
        fielderId: null,
      });
    }

    // Over 2 by b2 (6 legal dot balls)
    for (let i = 1; i <= 6; i += 1) {
      doc = appendLegalBall(doc, {
        clientUuid: `00000000-0000-4000-8000-00000000001${i}`,
        strikerId: "a2",
        nonStrikerId: "a1",
        bowlerId: "b2",
        runsBat: 0,
        extraType: null,
        extraRuns: 0,
        wicketType: null,
        dismissedId: null,
        fielderId: null,
      });
    }

    // After over 2, b1 and b2 have both finished their 1-over max; only b3 is eligible
    const nextBowlers = bowlerOptions(doc);
    expect(nextBowlers.required).toBe(true);
    expect(nextBowlers.options.map((p) => p.id)).toEqual(["b3"]);

    // Attempting to bowl b1 again throws bowler_over_limit
    expect(() =>
      appendLegalBall(doc, {
        clientUuid: "00000000-0000-4000-8000-000000000099",
        strikerId: "a1",
        nonStrikerId: "a2",
        bowlerId: "b1",
        runsBat: 0,
        extraType: null,
        extraRuns: 0,
        wicketType: null,
        dismissedId: null,
        fielderId: null,
      }),
    ).toThrow(new ScoringError("bowler_over_limit"));
  });
});
