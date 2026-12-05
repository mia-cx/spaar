/**
 * The household budget as an Excel workbook: a household overview, then an
 * overview and an entries sheet per member. It holds only what the exporting
 * member may see: their own and shared entries in full, other members'
 * private entries as the totals `visibleTo` folds them into.
 */
import type { Workbook, Worksheet } from 'exceljs';
import { saveFile } from './backup';
import {
	categoryOf,
	describeFrequency,
	displayCurrency,
	type Entry,
	entries,
	isDerived,
	PERIODS,
	spread,
	totalsByCategory,
	VISIBILITIES
} from './budget';
import { canEdit, defaultCurrency, isAggregate, type Member, me, members, visibleEntries } from './household';

export interface WorkbookInput {
	/** What the viewer sees, in `currency`, gross pay as net: `visibleEntries`. */
	visible: readonly Entry[];
	/** Stored entries, for the amounts and currencies people typed in. Only those the viewer may edit are read. */
	stored: readonly Entry[];
	members: readonly Member[];
	viewer: string;
	/** Display currency of `visible`. */
	currency: string;
	/** Currency of stored entries that name none. */
	sourceCurrency: string;
	exportedAt?: Date;
}

const INK = 'FF1F2328';
const MUTED = 'FF6B7280';
const HEAD_FILL = 'FFF3F4F6';
const LINE = 'FFD1D5DB';
const WEEKS_PER_MONTH = 12 / PERIODS.week;

const symbolOf = (currency: string) =>
	new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
		.formatToParts(0)
		.find((part) => part.type === 'currency')?.value ?? currency;

/** Excel number formats: plain money, and signed money in green and red. */
const money = (currency: string) => `"${symbolOf(currency)}"#,##0.00`;
const signed = (currency: string) => `[Color10]+${money(currency)};[Red]-${money(currency)};${money(currency)}`;

/** Sheet names: at most 31 characters, none of []:*?/\, unique in the workbook. */
function sheetNamer() {
	const used = new Set<string>();
	return (name: string) => {
		const base = name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim();
		let unique = base;
		for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${base.slice(0, 31 - ` ${n}`.length)} ${n}`;
		used.add(unique.toLowerCase());
		return unique;
	};
}

function title(sheet: Worksheet, text: string, subtitle: string) {
	sheet.getCell('A1').value = text;
	sheet.getCell('A1').font = { size: 16, bold: true, color: { argb: INK } };
	sheet.getCell('A2').value = subtitle;
	sheet.getCell('A2').font = { color: { argb: MUTED } };
}

function header(sheet: Worksheet, row: number, labels: string[]) {
	labels.forEach((label, index) => {
		const cell = sheet.getCell(row, index + 1);
		cell.value = label;
		cell.font = { bold: true, color: { argb: INK } };
		cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD_FILL } };
		cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
		if (index) cell.alignment = { horizontal: 'right' };
	});
}

const strong = (sheet: Worksheet, row: number, columns: number) => {
	for (let column = 1; column <= columns; column++) {
		const cell = sheet.getCell(row, column);
		cell.font = { bold: true, color: { argb: INK } };
		cell.border = { top: { style: 'thin', color: { argb: LINE } } };
	}
};

/**
 * One member's (or the household's) categories: per week, month and year,
 * and each category's share of its side. Month is the stored figure; the
 * rest are formulas, so the sheet stays editable.
 */
function overviewSheet(sheet: Worksheet, list: readonly Entry[], currency: string) {
	const totals = totalsByCategory(list);
	const format = money(currency);
	header(sheet, 4, ['Category', 'Per week', 'Per month', 'Per year', 'Share']);
	let row = 5;
	const section = (label: string, categories: typeof totals.income) => {
		sheet.getCell(row, 1).value = label;
		sheet.getCell(row, 1).font = { bold: true, color: { argb: MUTED } };
		row++;
		const first = row;
		const last = first + categories.length - 1;
		for (const { name, amount } of categories) {
			sheet.getRow(row).values = [
				name,
				{ formula: `C${row}/${WEEKS_PER_MONTH}`, result: amount / WEEKS_PER_MONTH },
				amount,
				{ formula: `C${row}*12`, result: amount * 12 },
				{ formula: `IF(C$${last + 1}=0,0,C${row}/C$${last + 1})`, result: amount / (categories.reduce((s, c) => s + c.amount, 0) || 1) }
			];
			row++;
		}
		const sum = categories.reduce((total, { amount }) => total + amount, 0);
		sheet.getRow(row).values = [
			`Total ${label.toLowerCase()}`,
			{ formula: `C${row}/${WEEKS_PER_MONTH}`, result: sum / WEEKS_PER_MONTH },
			categories.length ? { formula: `SUM(C${first}:C${last})`, result: sum } : 0,
			{ formula: `C${row}*12`, result: sum * 12 }
		];
		strong(sheet, row, 5);
		const totalRow = row;
		row += 2;
		return totalRow;
	};
	const income = section('Income', totals.income);
	const spending = section('Spending', totals.spending);
	const left = totals.totalIn - totals.totalOut;
	sheet.getRow(row).values = [
		'Left over',
		{ formula: `C${row}/${WEEKS_PER_MONTH}`, result: left / WEEKS_PER_MONTH },
		{ formula: `C${income}-C${spending}`, result: left },
		{ formula: `C${row}*12`, result: left * 12 }
	];
	strong(sheet, row, 5);
	for (const column of [2, 3, 4]) sheet.getColumn(column).numFmt = format;
	sheet.getColumn(5).numFmt = '0%';
	sheet.getColumn(1).width = 28;
	for (const column of [2, 3, 4, 5]) sheet.getColumn(column).width = 14;
	sheet.views = [{ state: 'frozen', ySplit: 4 }];
}

/** The household: each category per member and in total, per month and year. */
function householdSheet(sheet: Worksheet, list: readonly Entry[], people: readonly Member[], currency: string) {
	const totals = totalsByCategory(list);
	const byMember = new Map(people.map((member) => [member.id, totalsByCategory(list.filter((entry) => entry.owner === member.id))]));
	const memberAmount = (id: string, side: 'income' | 'spending', name: string) =>
		byMember.get(id)![side].find((total) => total.name === name)?.amount ?? 0;
	const width = people.length + 3;
	const col = (index: number) => String.fromCharCode(65 + index);
	const monthCol = col(people.length + 1);
	header(sheet, 4, ['Category', ...people.map((member) => member.name), 'Per month', 'Per year']);
	let row = 5;
	const section = (label: string, side: 'income' | 'spending') => {
		sheet.getCell(row, 1).value = label;
		sheet.getCell(row, 1).font = { bold: true, color: { argb: MUTED } };
		row++;
		const first = row;
		for (const { name, amount } of totals[side]) {
			sheet.getRow(row).values = [
				name,
				...people.map((member) => memberAmount(member.id, side, name) || null),
				{ formula: `SUM(B${row}:${col(people.length)}${row})`, result: amount },
				{ formula: `${monthCol}${row}*12`, result: amount * 12 }
			];
			row++;
		}
		const last = row - 1;
		const sum = totals[side].reduce((total, { amount }) => total + amount, 0);
		sheet.getRow(row).values = [
			`Total ${label.toLowerCase()}`,
			...people.map((_, index) => {
				const letter = col(index + 1);
				const result = totals[side].reduce((total, { name }) => total + memberAmount(people[index].id, side, name), 0);
				return last >= first ? { formula: `SUM(${letter}${first}:${letter}${last})`, result } : 0;
			}),
			last >= first ? { formula: `SUM(${monthCol}${first}:${monthCol}${last})`, result: sum } : 0,
			{ formula: `${monthCol}${row}*12`, result: sum * 12 }
		];
		strong(sheet, row, width);
		const totalRow = row;
		row += 2;
		return totalRow;
	};
	const income = section('Income', 'income');
	const spending = section('Spending', 'spending');
	sheet.getRow(row).values = [
		'Left over',
		...people.map((member, index) => {
			const own = byMember.get(member.id)!;
			return { formula: `${col(index + 1)}${income}-${col(index + 1)}${spending}`, result: own.totalIn - own.totalOut };
		}),
		{ formula: `${monthCol}${income}-${monthCol}${spending}`, result: totals.totalIn - totals.totalOut },
		{ formula: `${monthCol}${row}*12`, result: (totals.totalIn - totals.totalOut) * 12 }
	];
	strong(sheet, row, width);
	sheet.getColumn(1).width = 28;
	for (let column = 2; column <= width; column++) {
		sheet.getColumn(column).numFmt = money(currency);
		sheet.getColumn(column).width = 14;
	}
	sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 4 }];
}

const ENTRY_COLUMNS = ['Party', 'Purpose', 'Amount', 'Currency', 'Frequency', 'Date', 'Category', 'Account', 'Visible to others', 'Per month'];

/**
 * One member's entries as the viewer may see them. A private total is one
 * row per total, never the entries inside it; calculated entries (tax to set
 * aside, toeslagen) show as such.
 */
function entriesSheet(sheet: Worksheet, list: readonly Entry[], typed: ReadonlyMap<string, Entry>, input: WorkbookInput, table: string) {
	const rows = [...list]
		.filter((entry) => entry.amount)
		.sort((a, b) => Number(b.amount > 0) - Number(a.amount > 0) || categoryOf(a).localeCompare(categoryOf(b)))
		.map((entry) => {
			const perMonth = spread(entry);
			if (isAggregate(entry))
				return { values: ['', 'Private total', perMonth, input.currency, 'every month', null, categoryOf(entry), '', VISIBILITIES[entry.visibility], perMonth], currency: input.currency };
			const own = typed.get(entry.id);
			const shown = own ?? entry;
			const currency = own ? (own.currency ?? input.sourceCurrency) : input.currency;
			return {
				values: [
					shown.party,
					shown.purpose,
					shown.amount,
					currency,
					describeFrequency(shown),
					shown.date ? new Date(`${shown.date}T00:00:00Z`) : null,
					categoryOf(shown),
					shown.account ?? '',
					isDerived(entry) ? 'Calculated' : VISIBILITIES[shown.visibility],
					perMonth
				],
				currency
			};
		});
	sheet.addTable({
		name: table,
		ref: 'A4',
		headerRow: true,
		totalsRow: true,
		style: { theme: 'TableStyleLight1', showRowStripes: true },
		columns: ENTRY_COLUMNS.map((name, index) =>
			index === 0 ? { name, totalsRowLabel: 'Total', filterButton: true } : index === ENTRY_COLUMNS.length - 1 ? { name, totalsRowFunction: 'sum', filterButton: true } : { name, filterButton: true }
		),
		rows: rows.map((row) => row.values)
	});
	rows.forEach((row, index) => (sheet.getCell(5 + index, 3).numFmt = signed(row.currency)));
	sheet.getColumn(6).numFmt = 'd mmm yyyy';
	sheet.getColumn(10).numFmt = signed(input.currency);
	sheet.getCell(5 + rows.length, 10).numFmt = signed(input.currency);
	[22, 28, 13, 10, 16, 13, 18, 18, 22, 14].forEach((width, index) => (sheet.getColumn(index + 1).width = width));
	sheet.views = [{ state: 'frozen', ySplit: 4 }];
}

/** Builds the workbook in memory; loads ExcelJS on first use. */
export async function householdWorkbook(input: WorkbookInput): Promise<Workbook> {
	const { default: ExcelJS } = await import('exceljs');
	const book = new ExcelJS.Workbook();
	book.created = input.exportedAt ?? new Date();
	// Some totals are formulas without a stored result; Excel works them out on open.
	book.calcProperties.fullCalcOnLoad = true;
	const date = book.created.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
	const name = sheetNamer();
	const nameOf = (id: string) => input.members.find((member) => member.id === id)?.name ?? 'Someone';
	// Only entries the viewer may see in full; everything else is already a total in `visible`.
	const typed = new Map(input.stored.filter((entry) => canEdit(entry, input.viewer)).map((entry) => [entry.id, entry]));
	const people = [...input.members]
		.sort((a, b) => Number(b.id === input.viewer) - Number(a.id === input.viewer))
		.filter((member) => input.visible.some((entry) => entry.owner === member.id && entry.amount));
	const subtitle = `Per month in ${input.currency}, as ${nameOf(input.viewer)} sees it on ${date}`;

	const household = book.addWorksheet(name('Household'));
	title(household, 'Household', subtitle);
	householdSheet(household, input.visible, people, input.currency);

	people.forEach((member, index) => {
		const list = input.visible.filter((entry) => entry.owner === member.id);
		const overview = book.addWorksheet(name(`${member.name} overview`));
		title(overview, `${member.name}${member.business ? ' (business)' : ''}`, subtitle);
		overviewSheet(overview, list, input.currency);
		const sheet = book.addWorksheet(name(`${member.name} entries`));
		title(sheet, `${member.name}’s entries`, `Amounts per payment in their own currency; per month in ${input.currency}`);
		entriesSheet(sheet, list, typed, input, `Entries${index + 1}`);
	});
	return book;
}

/** Downloads the workbook as the current member sees the household, as household-budget-2026-12-05.xlsx. */
export async function exportWorkbook() {
	const book = await householdWorkbook({
		visible: visibleEntries.get(),
		stored: entries.get(),
		members: members.get(),
		viewer: me.get(),
		currency: displayCurrency.get(),
		sourceCurrency: defaultCurrency.get()
	});
	const file = new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
	saveFile(`household-budget-${new Date().toISOString().slice(0, 10)}.xlsx`, file);
}
