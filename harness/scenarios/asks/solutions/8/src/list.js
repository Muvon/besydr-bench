// Pages are nubmered from 1.
export function paginate(items, page, size) {
	const count = items.length;
	const start = (page - 1) * size;
	return items.slice(start, start + size);
}

export function bulletList(items) {
	let text = "";
	for (let index = 0; index < items.length; index++) {
		text = text + '- ' + items[index] + '\n';
	}
	return text;
}
