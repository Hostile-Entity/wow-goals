import { describe, expect, it } from "vitest";
import { noteSuggestions } from "../../src/state/noteSuggestions";
import { Note, Topic } from "../../src/types";

const at = "2026-11-02T12:00:00.000Z";
const topic = (id: string, name: string): Topic => ({ id, name, createdAt: at, updatedAt: at });
let count = 0;
function note(title: string, fields: Partial<Note> = {}): Note {
  const [name, description = ""] = title.split(" — ");
  return {
    id: `n${++count}`, title: name, description, createdAt: at, updatedAt: at,
    status: "inbox", topicIds: [], pinned: false, ...fields,
  };
}
const filed = (title: string, topicId: string) =>
  note(title, { status: "reference", topicIds: [topicId] });
const minute = (day: number, hour: number, min: number) =>
  new Date(Date.UTC(2026, 10, day, hour, min)).toISOString();

const topics = [
  topic("garden", "Garden"), topic("buy", "To buy"), topic("work", "Work"),
  topic("books", "Books"), topic("health", "Health"),
];
const library = [
  filed("Plant tomatoes in April", "garden"), filed("Compost bin ideas", "garden"),
  filed("Greenhouse needs new glass", "garden"),
  filed("Milk, eggs, bread", "buy"), filed("New bike lights", "buy"), filed("Printer paper", "buy"),
  filed("Q1 planning notes", "work"), filed("Ask Dana about the budget review", "work"),
  filed("Read Deep Work by Cal Newport", "books"), filed("Dentist checkup in January", "health"),
];
const flights = note("Trip to Lisbon: book flights — compare prices", { createdAt: minute(2, 21, 2) });
const hotel = note("Lisbon hotel options — near Alfama", { createdAt: minute(2, 21, 5) });
const packing = note("Pack list for the trip — adapters, sunscreen", { createdAt: minute(2, 21, 8) });
const tomatoes = note("Tomato varieties to try — cherry, San Marzano", { createdAt: minute(3, 8, 10) });
const door = note("Fix greenhouse door — hinge is loose", { createdAt: minute(5, 18, 30) });
const shade = note("Greenhouse tomatoes need shade", { createdAt: minute(7, 10, 0) });
const batteries = note("Batteries for bike lights", { createdAt: minute(8, 9, 0) });
const habits = note("Random thought about habits", { createdAt: minute(6, 22, 15) });
const budget = note("Budget review slides — numbers from finance", { createdAt: minute(4, 12, 0) });
const inbox = [flights, hotel, packing, tomatoes, door, shade, batteries, habits, budget];

describe("note suggestions", () => {
  const suggestions = noteSuggestions([...library, ...inbox], topics);

  it("suggests the topic whose notes share the most important words", () => {
    expect(suggestions.topicsFor(batteries.id).map((t) => t.name)).toEqual(["To buy"]);
    expect(suggestions.topicsFor(budget.id).map((t) => t.name)).toEqual(["Work"]);
    expect(suggestions.topicsFor(shade.id).map((t) => t.name)).toEqual(["Garden"]);
  });

  it("suggests nothing when nothing fits well enough", () => {
    expect(suggestions.topicsFor(habits.id)).toEqual([]);
    expect(suggestions.topicsFor("missing")).toEqual([]);
  });

  it("matches a topic by its name before it has any notes", () => {
    const fresh = noteSuggestions([note("Ideas for the garden path")], [topic("garden", "Garden")]);
    expect(fresh.topicsFor(`n${count}`).map((t) => t.name)).toEqual(["Garden"]);
  });

  it("groups related notes, and names a new topic when none fits", () => {
    expect(suggestions.groups()).toEqual([
      { noteIds: [flights.id, hotel.id, packing.id], topics: [], newTopic: "Lisbon" },
      { noteIds: [tomatoes.id, door.id, shade.id], topics: [topics[0]] },
    ]);
  });

  it("only groups notes that still need sorting", () => {
    const sorted = { ...hotel, status: "reference" as const, topicIds: ["garden"] };
    const converted = { ...packing, triagedTo: "task" as const };
    const groups = noteSuggestions([...library, flights, sorted, converted], topics).groups();
    expect(groups).toEqual([]);
  });

  it("time alone doesn't make notes related, but brings in a note that shares less", () => {
    const close = minute(9, 10, 0);
    const a = note("Call the plumber", { createdAt: close });
    const b = note("Birthday card for Ana", { createdAt: close });
    expect(noteSuggestions([a, b], []).groups()).toEqual([]);

    // A note sharing a word with only 1 of 4 notes joins only when written close to them.
    const kitchen = [0, 2, 4, 6].map((min, i) =>
      note(`Kitchen ${["cabinets", "worktop", "lights", "sink"][i]}`, { createdAt: minute(10, 9, min) }));
    const tiles = note("Grout colour for the tiles", { createdAt: minute(10, 9, 8) });
    kitchen[0].description = "matching tiles";
    expect(noteSuggestions([...kitchen, tiles], []).groups()[0].noteIds).toContain(tiles.id);
    const later = { ...tiles, createdAt: minute(14, 9, 8) };
    expect(noteSuggestions([...kitchen, later], []).groups()[0].noteIds).not.toContain(later.id);
  });

  it("matches singular and plural, and -ing forms, without breaking words that end in e", () => {
    const pairs = [
      ["Recipe for pancakes", "Pancake recipes to try"],
      ["Meeting notes", "Note from the meeting"],
      ["Boxes for moving", "Moving box sizes"],
      ["Planning the garden", "Garden plan"],
      ["Stories to read", "Story ideas"],
    ];
    for (const [a, b] of pairs)
      expect(noteSuggestions([note(a), note(b)], []).groups(), `${a} / ${b}`).toHaveLength(1);
  });

  it("keeps a large theme together, however many notes it has", () => {
    const iran = [
      "Iran-contra initiative", "Colonel North Iran affair", "Iran notes", "Iran contra timeline",
      "Contra funding through Iran arms sales", "Reagan and the Iran affair", "Poindexter role in Iran-Contra",
      "Iran hostages 1985",
    ].map((title) => note(title));
    const other = [note("Buy milk"), note("Gym plan"), note("Plan trip to Rome"), note("Rome hotels")];
    const groups = noteSuggestions([...iran, ...other], []).groups();
    expect(groups[0]).toEqual({ noteIds: iran.map((n) => n.id), topics: [], newTopic: "Iran" });
    // "plan" says what kind of note it is, so Gym and Rome stay apart.
    expect(groups.slice(1).map((g) => g.newTopic)).toEqual(["Rome"]);
  });

  it("doesn't chain notes that each share a word with the next", () => {
    const chain = [
      "Call the bank about the card", "Bank statement for taxes", "Taxes: find receipts",
      "Receipts from the hardware store", "Hardware store: buy screws", "Buy screws and wall plugs",
      "Wall paint colour", "Paint brushes",
    ].map((title) => note(title));
    const groups = noteSuggestions(chain, []).groups();
    expect(Math.max(...groups.map((g) => g.noteIds.length))).toBeLessThanOrEqual(3);
  });

  it("ignores dates, which say when and not what about", () => {
    expect(noteSuggestions([note("Dentist on Tuesday"), note("Tuesday: Spanish lesson")], []).groups())
      .toEqual([]);
  });

  it("suggests an existing topic when the shared word is its name", () => {
    const a = note("Lisbon tram map");
    const b = note("Lisbon food tour");
    expect(noteSuggestions([a, b], [topic("lis", "lisbon")]).groups())
      .toEqual([{ noteIds: [a.id, b.id], topics: [topic("lis", "lisbon")] }]);
  });
});
