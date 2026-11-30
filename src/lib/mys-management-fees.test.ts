import { describe, expect, it } from "vitest";
import { computeDueManagementFee, convertHandledPeriod, currentPeriodFor, nextManagementFee } from "@/lib/mys-management-fees";
import type { MysManagementFeeTemplate } from "@/lib/types/database";

function template(overrides: Partial<MysManagementFeeTemplate> = {}) {
  return {
    id: "t1",
    boat_id: "b1",
    amount: 500,
    charge_label: "Management fees",
    frequency: "monthly" as const,
    trigger_day: null,
    trigger_month: null,
    start_date: null,
    last_handled_period: null,
    active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("computeDueManagementFee", () => {
  describe("monthly, never handled yet (anchored to created_at)", () => {
    it("does not fire before the default lead-days trigger", () => {
      expect(computeDueManagementFee(template({ created_at: "2026-08-01T00:00:00.000Z" }), new Date(2026, 7, 26))).toBeNull(); // Aug 26
    });

    it("fires on the default lead-days trigger (4 days before the creation month ends)", () => {
      const due = computeDueManagementFee(template({ created_at: "2026-08-01T00:00:00.000Z" }), new Date(2026, 7, 27)); // Aug 27 (Aug has 31 days)
      expect(due).toEqual({
        templateId: "t1",
        boatId: "b1",
        amount: 500,
        description: "Management fees September",
        period: "2026-09",
      });
    });

    it("keeps firing the same period every later day of that month too", () => {
      expect(computeDueManagementFee(template({ created_at: "2026-08-01T00:00:00.000Z" }), new Date(2026, 7, 30))?.period).toBe("2026-09");
    });

    it("stays due (same period) even after the calendar month has rolled over, if never handled", () => {
      const due = computeDueManagementFee(template({ created_at: "2026-08-01T00:00:00.000Z" }), new Date(2026, 8, 15)); // Sep 15
      expect(due?.period).toBe("2026-09");
      expect(due?.description).toBe("Management fees September");
    });

    it("adapts the lead day to a shorter month (February)", () => {
      const due = computeDueManagementFee(template({ created_at: "2026-02-05T00:00:00.000Z" }), new Date(2026, 1, 24)); // Feb 24 (Feb has 28 days)
      expect(due?.description).toBe("Management fees March");
    });

    it("uses the template's own charge_label instead of a hardcoded one", () => {
      const due = computeDueManagementFee(
        template({ charge_label: "Other fees", created_at: "2026-08-01T00:00:00.000Z" }),
        new Date(2026, 7, 27)
      );
      expect(due?.description).toBe("Other fees September");
    });

    it("rolls the target month/year over correctly across a December trigger", () => {
      const due = computeDueManagementFee(template({ created_at: "2026-12-01T00:00:00.000Z" }), new Date(2026, 11, 27)); // Dec 27, 2026
      expect(due?.description).toBe("Management fees January");
      expect(due?.period).toBe("2027-01");
    });
  });

  describe("monthly, Storage fees bill for the month just ending (arrears), not the upcoming one", () => {
    it("names the prior month, not the period's own month", () => {
      const due = computeDueManagementFee(
        template({ charge_label: "Storage fees", created_at: "2026-08-01T00:00:00.000Z" }),
        new Date(2026, 7, 27) // Aug 27 -> period 2026-09
      );
      expect(due?.period).toBe("2026-09");
      expect(due?.description).toBe("Storage fees August");
    });

    it("rolls the displayed month/year back correctly across a January period", () => {
      const due = computeDueManagementFee(
        template({ charge_label: "Storage fees", created_at: "2026-12-01T00:00:00.000Z" }),
        new Date(2026, 11, 27) // Dec 27, 2026 -> period 2027-01
      );
      expect(due?.period).toBe("2027-01");
      expect(due?.description).toBe("Storage fees December");
    });

    it("still advances the tracked period forward normally once handled", () => {
      const due = computeDueManagementFee(template({ charge_label: "Storage fees", last_handled_period: "2026-09" }), new Date(2026, 8, 26)); // Sep 26 -> period 2026-10
      expect(due?.period).toBe("2026-10");
      expect(due?.description).toBe("Storage fees September");
    });
  });

  describe("monthly, fixed trigger_day (MA BELLE, day 10)", () => {
    it("does not fire before that day", () => {
      expect(
        computeDueManagementFee(template({ created_at: "2026-08-01T00:00:00.000Z", trigger_day: 10 }), new Date(2026, 7, 9))
      ).toBeNull();
    });

    it("fires on that day, and stays due on later days too", () => {
      const base = template({ created_at: "2026-08-01T00:00:00.000Z", trigger_day: 10 });
      expect(computeDueManagementFee(base, new Date(2026, 7, 10))?.description).toBe("Management fees September");
      expect(computeDueManagementFee(base, new Date(2026, 7, 20))?.description).toBe("Management fees September");
    });
  });

  describe("monthly, already handled at least once", () => {
    it("is not due again until the next period's own trigger day", () => {
      expect(computeDueManagementFee(template({ last_handled_period: "2026-09" }), new Date(2026, 8, 20))).toBeNull(); // Sep 20, before Sep 26
    });

    it("becomes due for the next period once its trigger day arrives", () => {
      const due = computeDueManagementFee(template({ last_handled_period: "2026-09" }), new Date(2026, 8, 26)); // Sep 26
      expect(due?.period).toBe("2026-10");
      expect(due?.description).toBe("Management fees October");
    });
  });

  it("never fires an inactive template", () => {
    expect(computeDueManagementFee(template({ active: false, created_at: "2026-08-01T00:00:00.000Z" }), new Date(2026, 8, 15))).toBeNull();
  });

  describe("quarterly (MINTU)", () => {
    it("does not fire before the trigger date", () => {
      expect(
        computeDueManagementFee(template({ frequency: "quarterly", created_at: "2026-04-01T00:00:00.000Z" }), new Date(2026, 5, 29))
      ).toBeNull(); // Jun 29
    });

    it("fires on the last day of the month before the quarter starts", () => {
      const due = computeDueManagementFee(template({ frequency: "quarterly", created_at: "2026-04-01T00:00:00.000Z" }), new Date(2026, 5, 30)); // Jun 30
      expect(due).toEqual({
        templateId: "t1",
        boatId: "b1",
        amount: 500,
        description: "Management fees Q3 (Jul-Sep)",
        period: "2026-Q3",
      });
    });

    it("stays due (same period) well after its trigger date, if never handled", () => {
      const due = computeDueManagementFee(template({ frequency: "quarterly", created_at: "2026-04-01T00:00:00.000Z" }), new Date(2026, 8, 29)); // Sep 29
      expect(due?.period).toBe("2026-Q3");
    });

    it("rolls the quarter year over correctly across a December trigger", () => {
      const due = computeDueManagementFee(
        template({ frequency: "quarterly", created_at: "2026-10-01T00:00:00.000Z" }),
        new Date(2026, 11, 31) // Dec 31, 2026
      );
      expect(due?.description).toBe("Management fees Q1 (Jan-Mar)");
      expect(due?.period).toBe("2027-Q1");
    });

    it("fires on trigger_day of the month before the quarter starts", () => {
      const t = template({ frequency: "quarterly", created_at: "2026-04-01T00:00:00.000Z", trigger_day: 10 });
      expect(computeDueManagementFee(t, new Date(2026, 5, 9))).toBeNull(); // Jun 9
      expect(computeDueManagementFee(t, new Date(2026, 5, 10))?.description).toBe("Management fees Q3 (Jul-Sep)"); // Jun 10
    });

    it("advances to the next quarter once the previous one is handled", () => {
      expect(
        computeDueManagementFee(template({ frequency: "quarterly", last_handled_period: "2026-Q3" }), new Date(2026, 8, 29)) // Sep 29, before Sep 30
      ).toBeNull();
      const due = computeDueManagementFee(template({ frequency: "quarterly", last_handled_period: "2026-Q3" }), new Date(2026, 8, 30)); // Sep 30
      expect(due?.period).toBe("2026-Q4");
    });
  });
});

describe("stopped / resumed templates", () => {
  it("a stopped template is never due, however long ago it was last handled", () => {
    expect(computeDueManagementFee(template({ active: false, last_handled_period: "2026-01" }), new Date(2026, 10, 27))).toBeNull();
  });

  it("currentPeriodFor names the month/quarter today falls in", () => {
    expect(currentPeriodFor("monthly", new Date(2026, 10, 27))).toBe("2026-11");
    expect(currentPeriodFor("quarterly", new Date(2026, 10, 27))).toBe("2026-Q4");
  });

  it("after resuming (last_handled_period = current period) the old stopped months are not offered", () => {
    const today = new Date(2026, 10, 27); // Nov 27
    // Handled up to current period 2026-11 -> next is December, whose trigger is Nov 27 (4 days before Nov 30)
    const due = computeDueManagementFee(template({ last_handled_period: currentPeriodFor("monthly", today) }), today);
    expect(due?.period).toBe("2026-12");
  });
});

describe("monthly trigger_day never overflows into the next month", () => {
  it("day 31 in a 30-day month fires on that month's last day", () => {
    const t = template({ trigger_day: 31, last_handled_period: "2026-11" }); // bills December, triggers in November (30 days)
    expect(computeDueManagementFee(t, new Date(2026, 10, 29))).toBeNull(); // Nov 29
    expect(computeDueManagementFee(t, new Date(2026, 10, 30))?.period).toBe("2026-12"); // Nov 30
  });
});

describe("yearly", () => {
  const yearly = (o: Partial<MysManagementFeeTemplate> = {}) =>
    template({ frequency: "yearly", trigger_month: 3, trigger_day: 10, last_handled_period: "2026", ...o });

  it("fires on its month and day of the next year, naming the year", () => {
    expect(computeDueManagementFee(yearly(), new Date(2027, 2, 9))).toBeNull(); // Mar 9
    const due = computeDueManagementFee(yearly(), new Date(2027, 2, 10)); // Mar 10
    expect(due?.period).toBe("2027");
    expect(due?.description).toBe("Management fees 2027");
  });

  it("stays due after its date until handled", () => {
    expect(computeDueManagementFee(yearly(), new Date(2027, 8, 1))?.period).toBe("2027");
  });

  it("never handled: starts with the creation year if its date is still ahead, else the next year", () => {
    const ahead = yearly({ last_handled_period: null, created_at: "2026-01-15T00:00:00.000Z" });
    expect(computeDueManagementFee(ahead, new Date(2026, 2, 10))?.period).toBe("2026");
    const passed = yearly({ last_handled_period: null, created_at: "2026-06-15T00:00:00.000Z" });
    expect(computeDueManagementFee(passed, new Date(2026, 11, 31))).toBeNull();
    expect(computeDueManagementFee(passed, new Date(2027, 2, 10))?.period).toBe("2027");
  });

  it("currentPeriodFor names the year", () => {
    expect(currentPeriodFor("yearly", new Date(2026, 10, 27))).toBe("2026");
  });
});

describe("convertHandledPeriod (frequency edited)", () => {
  it("keeps the next cycle right after the last handled one", () => {
    expect(convertHandledPeriod("2026-12", "monthly", "quarterly")).toBe("2026-Q4");
    expect(convertHandledPeriod("2026-12", "monthly", "yearly")).toBe("2026");
    expect(convertHandledPeriod("2026-Q4", "quarterly", "monthly")).toBe("2026-12");
    expect(convertHandledPeriod("2026-Q2", "quarterly", "monthly")).toBe("2026-06");
    expect(convertHandledPeriod("2026", "yearly", "monthly")).toBe("2026-12");
    expect(convertHandledPeriod("2026", "yearly", "quarterly")).toBe("2026-Q4");
  });

  it("leaves an unchanged frequency or a never-handled template alone", () => {
    expect(convertHandledPeriod("2026-11", "monthly", "monthly")).toBe("2026-11");
    expect(convertHandledPeriod(null, "monthly", "yearly")).toBeNull();
  });
});

describe("start_date (earliest date a charge can be scheduled)", () => {
  const withStart = (start_date: string | null, o: Partial<MysManagementFeeTemplate> = {}) =>
    template({ last_handled_period: "2026-11", start_date, ...o }); // would normally bill 2026-12, due Nov 26

  it("no start date: the schedule is unchanged", () => {
    expect(nextManagementFee(withStart(null)).period).toBe("2026-12");
  });

  it("a start date on or before the due date changes nothing", () => {
    expect(nextManagementFee(withStart("2026-11-26")).period).toBe("2026-12");
    expect(nextManagementFee(withStart("2020-01-01")).period).toBe("2026-12");
  });

  it("skips every period whose due date falls before the start date", () => {
    // 2026-12 is due Nov 26, 2027-01 due Dec 27: the first due on/after Dec 1 is January's
    expect(nextManagementFee(withStart("2026-12-01")).period).toBe("2027-01");
    expect(computeDueManagementFee(withStart("2026-12-01"), new Date(2026, 11, 26))).toBeNull();
    expect(computeDueManagementFee(withStart("2026-12-01"), new Date(2026, 11, 27))?.period).toBe("2027-01");
  });

  it("uses the rule's own frequency and billing day for the actual date", () => {
    const q = nextManagementFee(withStart("2027-02-01", { frequency: "quarterly", last_handled_period: "2026-Q4", trigger_day: 15 }));
    expect(q.period).toBe("2027-Q2"); // Q1's date (Dec 15) is before the start; Q2's is Mar 15
    expect(q.dueDate).toEqual(new Date(2027, 2, 15));
    const y = nextManagementFee(withStart("2027-04-01", { frequency: "yearly", trigger_month: 3, trigger_day: 10, last_handled_period: "2026" }));
    expect(y.period).toBe("2028"); // 2027's date (Mar 10) is before the start
  });

  it("never moves a rule back before what was already handled", () => {
    expect(nextManagementFee(withStart("2020-01-01", { last_handled_period: "2026-12" })).period).toBe("2027-01");
  });
});

describe("nextManagementFee", () => {
  it("gives the due date and description without looking at today", () => {
    const next = nextManagementFee(template({ last_handled_period: "2026-11" }));
    expect(next.period).toBe("2026-12");
    expect(next.description).toBe("Management fees December");
    expect(next.dueDate).toEqual(new Date(2026, 10, 26));
  });
});
