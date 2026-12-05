/// <reference types="webmcp-types" />
import {
	addEntries,
	describeFrequency,
	displayCurrency,
	environment,
	isDerived,
	type Entry,
	type Share,
	type EntryFields,
	entries,
	newEntry,
	parseFrequency,
	removeEntries,
	spread,
	TAX_KINDS,
	type TaxKind,
	totalsByCategory,
	updateEntry,
	VISIBILITIES,
	type Visibility
} from './budget';
import { formatDay, MONTH_NAMES, yearView } from './calendar';
import { addMember, canEdit, findMember, isAggregate, locked, me, memberNames, visibleEntries } from './household';
import { addRelated } from './related';
import { currencies } from './rates';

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

const VISIBILITY_KEYS = Object.keys(VISIBILITIES) as Visibility[];
const TAX_KIND_KEYS = Object.keys(TAX_KINDS) as TaxKind[];

const ENTRY_FIELDS = {
	party: { type: 'string', description: 'Who receives the money, or who pays it for income.' },
	purpose: { type: 'string', description: 'What the money is for, e.g. "rent" or "phone plan".' },
	amount: { type: 'number', description: 'Amount per payment in its currency. Negative for money out, positive for income.' },
	currency: { type: 'string', description: 'ISO code like "EUR" or "USD". Defaults to the household currency.' },
	frequency: {
		type: 'string',
		description: 'How often it repeats: "daily", "weekly", "monthly", "quarterly", "yearly", or "every 3 weeks".'
	},
	date: { type: 'string', description: 'Any date it is paid, YYYY-MM-DD. Repeats from there. Defaults to today.' },
	category: { type: 'string', description: 'Budget category, e.g. "Housing". Reuse existing ones.' },
	account: { type: 'string', description: 'Bank account the money moves through, by the household\'s name for it. Reuse existing ones.' },
	visibility: {
		type: 'string',
		enum: VISIBILITY_KEYS,
		description:
			'What other members see: "shared" everything (default); private as a total in its "category", a "personal" total, or a "household" total.'
	},
	withheld: {
		type: 'number',
		description: 'Gross income with tax withheld: the tax per payment as the payslip shows it. Omit to let the app calculate it.'
	},
	parts: {
		type: 'array',
		description: 'Expenses: parts of the total per payment, like service costs billed with the rent. For rent, only the rest counts as bare rent for huurtoeslag.',
		items: {
			type: 'object',
			properties: {
				label: { type: 'string', description: 'Bill line, e.g. "Service costs".' },
				amount: { type: 'number', description: 'Positive amount of the total per payment.' }
			},
			required: ['label', 'amount']
		}
	},
	deductions: {
		type: 'array',
		description: 'Wage, benefit or Wajong with tax withheld: amounts per payment taken off before tax, as on the payslip.',
		items: {
			type: 'object',
			properties: {
				label: { type: 'string', description: 'Payslip line, e.g. "Pension" or "ANW-hiaat".' },
				amount: { type: 'number', description: 'Positive amount taken off per payment.' }
			},
			required: ['label', 'amount']
		}
	},
	shares: {
		type: 'object',
		additionalProperties: { type: ['number', 'string'] },
		description:
			'Expense the owner pays in full and shares: member name to what they pay back per payment, a percentage like "37.5%" or an amount like 500. {} stops sharing.'
	},
	tax: {
		type: 'string',
		enum: TAX_KIND_KEYS,
		description:
			'Income only, Dutch tax: "net" already taxed (default); "wage", "benefit" or "wajong" gross with tax withheld; "self" gross, earner files and pays tax and Zvw (e.g. nanny); "untaxed" e.g. child benefit.'
	}
} as const;

interface FieldInput {
	party?: string;
	purpose?: string;
	amount?: number;
	frequency?: string;
	date?: string;
	category?: string;
	visibility?: string;
	tax?: string;
	deductions?: { label: string; amount: number }[];
	parts?: { label: string; amount: number }[];
	withheld?: number;
	currency?: string;
	account?: string;
	shares?: Record<string, unknown>;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const round = (amount: number) => Math.round(amount * 100) / 100;

/** Turns agent input into entry fields, or a message saying what to fix. */
function readFields({ frequency, amount, date, visibility, tax, deductions, parts, currency, shares, ...text }: FieldInput): EntryFields | string {
	const fields: EntryFields = { ...text };
	if (shares !== undefined) {
		const read: Record<string, Share> = {};
		for (const [name, given] of Object.entries(shares)) {
			const member = findMember(name);
			if (!member) return `shares: no household member named "${name}".`;
			if (typeof given !== 'number' && typeof given !== 'string') return `shares: give ${name}'s share as a number or a percentage string.`;
			const percent = typeof given === 'string' && given.trim().endsWith('%');
			const value = Number(String(given).replace('%', '').trim());
			if (!(value > 0)) return `shares: ${name}'s share must be a positive amount or percentage, like 500 or "37.5%".`;
			read[member.id] = { value, unit: percent ? 'percent' : 'amount' };
		}
		if (amount !== undefined && amount > 0 && Object.keys(read).length) return 'shares apply to expenses only; use a negative amount.';
		fields.shares = Object.keys(read).length ? read : undefined;
	}
	if (amount !== undefined) {
		if (!Number.isFinite(amount) || amount === 0) return `amount ${amount} must be a non-zero number.`;
		fields.amount = round(amount);
		fields.estimate = false;
	}
	if (currency !== undefined) {
		const code = currency.trim().toUpperCase();
		if (!(code in currencies.get())) return `currency "${currency}" has no exchange rate; use one of ${Object.keys(currencies.get()).join(', ')}.`;
		fields.currency = code;
	}
	if (fields.withheld !== undefined && !(fields.withheld >= 0)) return 'withheld must be zero or more.';
	if (parts !== undefined) {
		if (parts.some((part) => !(part.amount >= 0))) return 'each part amount must be zero or more.';
		fields.parts = parts.map(({ label, amount }) => ({ id: crypto.randomUUID(), label, amount: round(amount) }));
	}
	if (deductions !== undefined) {
		if (deductions.some((deduction) => !(deduction.amount >= 0))) return 'each deduction amount must be zero or more.';
		fields.deductions = deductions.map(({ label, amount }) => ({ id: crypto.randomUUID(), label, amount: round(amount) }));
	}
	if (tax !== undefined) {
		if (!TAX_KIND_KEYS.includes(tax as TaxKind)) return `tax must be one of ${TAX_KIND_KEYS.join(', ')}.`;
		if (amount !== undefined && amount < 0) return 'tax applies to income only; use a positive amount.';
		fields.tax = tax as TaxKind;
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
	if (visibility !== undefined) {
		if (!VISIBILITY_KEYS.includes(visibility as Visibility)) return `visibility must be one of ${VISIBILITY_KEYS.join(', ')}.`;
		fields.visibility = visibility as Visibility;
	}
	return fields;
}

const visible = () => visibleEntries.get();
const nameOf = (id: string) => memberNames.get().get(id) ?? 'Unknown';

const perMonth = () => {
	const { totalIn, totalOut } = totalsByCategory(visible());
	return {
		// Which budget the tools read and change: today's, or the projection the person switched to.
		budget: environment.get(),
		currency: displayCurrency.get(),
		perMonth: { in: round(totalIn), out: round(totalOut), left: round(totalIn - totalOut) }
	};
};

/** The entry `id` if the current member may change it, else a message saying why not. */
function editable(id: string): Entry | string {
	const entry = entries.get().find((candidate) => candidate.id === id);
	if (!entry || !canEdit(entry, me.get())) return `No entry with id "${id}" you can change. Call list-budget-entries for ids.`;
	return entry;
}

const LOCKED = 'The budget is locked. Ask the person using this device to unlock it, then try again.';

/** Like exposeTool, but the tool answers with LOCKED while the current member is behind their PIN. */
const exposeBudgetTool = <const I extends object>(tool: WebMCP.ModelContextToolFromSchema<I>) =>
	exposeTool({ ...tool, execute: (input, options) => (locked.get() ? LOCKED : tool.execute(input, options)) });

/** Registers the budget tools; returns a function that unregisters them all. */
export function exposeBudgetTools(): () => void {
	const unregister = [
		exposeBudgetTool({
			name: 'add-budget-entries',
			description:
				'Adds recurring payments and income to the household budget in one go. Use it to seed or extend the budget. Adds nothing if any entry is invalid, and says which to fix.',
			inputSchema: {
				type: 'object',
				properties: {
					entries: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								...ENTRY_FIELDS,
								owner: {
									type: 'string',
									description: 'Household member it belongs to, by name. Defaults to the current member; new names join the household.'
								}
							},
							required: ['party', 'amount', 'frequency']
						}
					},
					addRelated: {
						type: 'boolean',
						description:
							'Also add the costs and income that usually come with these entries (e.g. utilities with rent) as estimates. Default false.'
					}
				},
				required: ['entries']
			},
			execute({ entries: input, addRelated: withRelated = false }) {
				const problems: string[] = [];
				const parsed = input.map((item, index) => {
					const fields = readFields(item);
					if (typeof fields === 'string') problems.push(`entries[${index}]: ${fields}`);
					const owner = item.owner?.trim();
					const member = owner ? findMember(owner) : undefined;
					if (member?.pin && member.id !== me.get())
						problems.push(`entries[${index}]: ${member.name} has a PIN, so only they can add their entries.`);
					return { fields: typeof fields === 'string' ? {} : fields, owner };
				});
				if (problems.length) return `Added nothing. Fix and resend all entries:\n${problems.join('\n')}`;
				const added = parsed.map(({ fields, owner }) =>
					newEntry({ ...fields, owner: owner ? (findMember(owner) ?? addMember(owner)).id : me.get() })
				);
				addEntries(added);
				const related = withRelated ? added.flatMap((entry) => addRelated(entry.id)) : [];
				return {
					added: added.length,
					ids: added.map((entry) => entry.id),
					...(related.length && { relatedEstimates: related.map(({ id, purpose, amount }) => ({ id, purpose, amount })) }),
					...perMonth()
				};
			}
		}),
		exposeBudgetTool({
			name: 'list-budget-entries',
			description:
				'Lists the budget entries the current member can see, with ids, as stored: amounts per payment in their own currency, gross for gross income (with its net beside it). Also lists calculated entries (tax to set aside, toeslagen) and other members\' private entries as totals only.',
			inputSchema: { type: 'object', properties: {} },
			annotations: { readOnlyHint: true, untrustedContentHint: true },
			execute(_input) {
				const list = visible();
				const stored = new Map(entries.get().map((entry) => [entry.id, entry]));
				const currency = displayCurrency.get();
				return {
					currentMember: nameOf(me.get()),
					entries: list.flatMap((counted) => {
						const entry = stored.get(counted.id);
						if (!entry) return [];
						const { every, unit, owner, shares, ...fields } = entry;
						const gross = entry.tax === 'wage' || entry.tax === 'benefit' || entry.tax === 'wajong';
						return [
							{
								...fields,
								owner: nameOf(owner),
								frequency: describeFrequency({ every, unit }),
								...(shares && {
									shares: Object.fromEntries(
										Object.entries(shares).map(([id, { value, unit }]) => [nameOf(id), unit === 'percent' ? `${value}%` : value])
									)
								}),
								...(gross && { netPerPayment: { amount: round(counted.amount), currency } })
							}
						];
					}),
					calculated: list
						.filter((entry) => isDerived(entry) && !isAggregate(entry))
						.map((entry) => ({ owner: nameOf(entry.owner), purpose: entry.purpose, perMonth: round(spread(entry)), currency })),
					privateTotals: list
						.filter(isAggregate)
						.map((entry) => ({ owner: nameOf(entry.owner), shownAs: entry.category, perMonth: round(spread(entry)) })),
					...perMonth()
				};
			}
		}),
		exposeBudgetTool({
			name: 'get-budget-overview',
			description: `Summarises the household budget in the viewer's display currency: income and spending per category per month, and the heaviest months and weeks of a year by date.`,
			inputSchema: {
				type: 'object',
				properties: { year: { type: 'integer', description: 'Calendar year for the heaviest months and weeks. Defaults to this year.' } }
			},
			annotations: { readOnlyHint: true, untrustedContentHint: true },
			execute({ year = new Date().getFullYear() }) {
				const list = visible();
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
		exposeBudgetTool({
			name: 'update-budget-entry',
			description:
				'Changes fields of one budget entry by id: your own, or any shared entry. Only the owner can change visibility. Omitted fields stay as they are.',
			inputSchema: {
				type: 'object',
				properties: { id: { type: 'string', description: 'Entry id from list-budget-entries.' }, ...ENTRY_FIELDS },
				required: ['id']
			},
			execute({ id, ...input }) {
				const entry = editable(id);
				if (typeof entry === 'string') return entry;
				const fields = readFields(input);
				if (typeof fields === 'string') return `Changed nothing: ${fields}`;
				if (fields.visibility && entry.owner !== me.get()) return `Changed nothing: only ${nameOf(entry.owner)} can change its visibility.`;
				updateEntry(id, fields);
				return { updated: id, ...perMonth() };
			}
		}),
		exposeBudgetTool({
			name: 'delete-budget-entries',
			description: 'Deletes budget entries by id (your own or shared ones), or all of your own entries with all: true.',
			inputSchema: {
				type: 'object',
				properties: {
					ids: { type: 'array', items: { type: 'string' }, description: 'Entry ids from list-budget-entries.' },
					all: { type: 'boolean', description: 'Delete every entry you own.' }
				}
			},
			annotations: { consequentialHint: true },
			execute({ ids = [], all = false }) {
				const targets = all
					? entries.get().filter((entry) => entry.owner === me.get())
					: ids.map(editable).filter((entry): entry is Entry => typeof entry !== 'string');
				removeEntries(new Set(targets.map((entry) => entry.id)));
				return { deleted: targets.length, ...perMonth() };
			}
		})
	];
	return () => {
		for (const stop of unregister) stop();
	};
}
