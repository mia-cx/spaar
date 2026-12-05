/// <reference types="webmcp-types" />
import {
	addEntries,
	CURRENCY,
	describeFrequency,
	type Entry,
	entries,
	newEntry,
	parseFrequency,
	removeEntries,
	totalsByCategory,
	updateEntry
} from './budget';
import { formatDay, MONTH_NAMES, yearView } from './calendar';

/** Registers a WebMCP tool when the browser supports it; returns its unregister function. */
export function exposeTool<const I extends object = object, const O extends object = object>(
	tool: WebMCP.ModelContextToolFromSchema<I, O>
): () => void {
	const context = document.modelContext;
	if (!context) return () => {};
	const registration = new AbortController();
	context
		.registerTool(tool, { signal: registration.signal })
		.catch((error) => console.warn(`WebMCP tool ${tool.name} not registered`, error));
	return () => registration.abort();
}

const ENTRY_FIELDS = {
	party: { type: 'string', description: 'Who receives the money, or who pays it for income.' },
	purpose: { type: 'string', description: 'What the money is for, e.g. "rent" or "phone plan".' },
	amount: { type: 'number', description: `Amount per payment in ${CURRENCY}. Negative for money out, positive for income.` },
	frequency: {
		type: 'string',
		description: 'How often it repeats: "daily", "weekly", "monthly", "quarterly", "yearly", or "every 3 weeks".'
	},
	date: { type: 'string', description: 'Any date it is paid, YYYY-MM-DD. Repeats from there. Defaults to today.' },
	category: { type: 'string', description: 'Budget category, e.g. "Housing". Reuse existing ones.' }
} as const;

interface FieldInput {
	party?: string;
	purpose?: string;
	amount?: number;
	frequency?: string;
	date?: string;
	category?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Turns agent input into entry fields, or a message saying what to fix. */
function readFields({ frequency, amount, date, ...text }: FieldInput): Partial<Omit<Entry, 'id'>> | string {
	const fields: Partial<Omit<Entry, 'id'>> = { ...text };
	if (amount !== undefined) {
		if (!Number.isFinite(amount) || amount === 0) return `amount ${amount} must be a non-zero number.`;
		fields.amount = round(amount);
	}
	if (frequency !== undefined) {
		const parsed = parseFrequency(frequency);
		if (!parsed) return `frequency "${frequency}" not understood; try "monthly" or "every 2 weeks".`;
		Object.assign(fields, parsed);
	}
	if (date !== undefined) {
		if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(date))) return `date "${date}" must be YYYY-MM-DD.`;
		fields.date = date;
	}
	return fields;
}

const round = (amount: number) => Math.round(amount * 100) / 100;

const perMonth = () => {
	const { totalIn, totalOut } = totalsByCategory(entries.get());
	return { perMonth: { in: round(totalIn), out: round(totalOut), left: round(totalIn - totalOut) } };
};

/** Registers the budget tools; returns a function that unregisters them all. */
export function exposeBudgetTools(): () => void {
	const unregister = [
		exposeTool({
			name: 'add-budget-entries',
			description:
				'Adds recurring payments and income to the budget in one go. Use it to seed or extend the budget. Adds nothing if any entry is invalid, and says which to fix.',
			inputSchema: {
				type: 'object',
				properties: {
					entries: {
						type: 'array',
						items: { type: 'object', properties: ENTRY_FIELDS, required: ['party', 'amount', 'frequency'] }
					}
				},
				required: ['entries']
			},
			execute({ entries: input }) {
				const problems: string[] = [];
				const added = input.map((item, index) => {
					const fields = readFields(item);
					if (typeof fields === 'string') problems.push(`entries[${index}]: ${fields}`);
					return newEntry(typeof fields === 'string' ? {} : fields);
				});
				if (problems.length) return `Added nothing. Fix and resend all entries:\n${problems.join('\n')}`;
				addEntries(added);
				return { added: added.length, ids: added.map((entry) => entry.id), ...perMonth() };
			}
		}),
		exposeTool({
			name: 'list-budget-entries',
			description: 'Lists every budget entry with its id. Amounts are per payment; negative is money out.',
			inputSchema: { type: 'object', properties: {} },
			annotations: { readOnlyHint: true, untrustedContentHint: true },
			execute(_input) {
				return {
					entries: entries.get().map(({ every, unit, ...entry }) => ({
						...entry,
						frequency: describeFrequency({ every, unit })
					})),
					...perMonth()
				};
			}
		}),
		exposeTool({
			name: 'get-budget-overview',
			description: `Summarises the budget in ${CURRENCY}: income and spending per category per month, and the heaviest months and weeks of a year by date.`,
			inputSchema: {
				type: 'object',
				properties: { year: { type: 'integer', description: 'Calendar year for the heaviest months and weeks. Defaults to this year.' } }
			},
			annotations: { readOnlyHint: true, untrustedContentHint: true },
			execute({ year = new Date().getFullYear() }) {
				const list = entries.get();
				const { income, spending } = totalsByCategory(list);
				const view = yearView(list, year);
				const named = (totals: typeof income) => totals.map(({ name, amount }) => ({ category: name, perMonth: round(amount) }));
				return {
					...perMonth(),
					income: named(income),
					spending: named(spending),
					heaviestMonths: view.months
						.map((month, index) => ({ month: `${MONTH_NAMES[index]} ${year}`, out: round(month.out) }))
						.sort((a, b) => b.out - a.out)
						.slice(0, 3),
					heaviestWeeks: [...view.weeks]
						.sort((a, b) => b.out - a.out)
						.slice(0, 3)
						.map((week) => ({ weekOf: formatDay(week.start), out: round(week.out) }))
				};
			}
		}),
		exposeTool({
			name: 'update-budget-entry',
			description: 'Changes fields of one budget entry by id. Omitted fields stay as they are.',
			inputSchema: {
				type: 'object',
				properties: { id: { type: 'string', description: 'Entry id from list-budget-entries.' }, ...ENTRY_FIELDS },
				required: ['id']
			},
			execute({ id, ...input }) {
				if (!entries.get().some((entry) => entry.id === id)) return `No entry with id "${id}". Call list-budget-entries for ids.`;
				const fields = readFields(input);
				if (typeof fields === 'string') return `Changed nothing: ${fields}`;
				updateEntry(id, fields);
				return { updated: id, ...perMonth() };
			}
		}),
		exposeTool({
			name: 'delete-budget-entries',
			description: 'Deletes budget entries by id, or every entry with all: true.',
			inputSchema: {
				type: 'object',
				properties: {
					ids: { type: 'array', items: { type: 'string' }, description: 'Entry ids from list-budget-entries.' },
					all: { type: 'boolean', description: 'Delete every entry.' }
				}
			},
			annotations: { consequentialHint: true },
			execute({ ids = [], all = false }) {
				const before = entries.get().length;
				removeEntries(new Set(all ? entries.get().map((entry) => entry.id) : ids));
				return { deleted: before - entries.get().length, ...perMonth() };
			}
		})
	];
	return () => {
		for (const stop of unregister) stop();
	};
}
