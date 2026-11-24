"""Преобразует общую учебную карту JSON в табличный ввод для Java."""
import json
import sys
from pathlib import Path

COLUMNS = {
    "floors": ("floor", "id", "number", "name"),
    "nodes": ("node", "id", "floor_id", "x", "z", "kind"),
    "passages": ("passage", "source", "target", "length_m", "kind", "enabled"),
    "shops": ("shop", "id", "name", "category", "node_id", "active"),
}


def cell(value):
    if isinstance(value, bool):
        return str(value).lower()
    if not isinstance(value, (str, int, float)):
        raise ValueError("Ожидается скалярное поле карты")
    result = str(value)
    if any(char in result for char in "\t\r\n"):
        raise ValueError("Поля табличного обмена не допускают табуляцию и перенос строки")
    return result


def main(input_path, output_path):
    plan = json.loads(Path(input_path).read_text(encoding="utf-8"))
    rows = []
    if not isinstance(plan, dict):
        raise ValueError("Ожидается объект карты")
    for collection, (label, *fields) in COLUMNS.items():
        records = plan.get(collection)
        if not isinstance(records, list):
            raise ValueError(f"{collection}: ожидается массив записей")
        for index, record in enumerate(records):
            location = f"{collection}[{index}]"
            if not isinstance(record, dict):
                raise ValueError(f"{location}: ожидается объект")
            columns = [label]
            for key in fields:
                if key not in record:
                    raise ValueError(f"{location}.{key}: отсутствует обязательное поле")
                try:
                    columns.append(cell(record[key]))
                except ValueError as error:
                    raise ValueError(f"{location}.{key}: {error}") from error
            rows.append("\t".join(columns))
    Path(output_path).write_text("\n".join(rows) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Использование: export_plan.py <карта.json> <карта.tsv>")
    try:
        main(*sys.argv[1:])
    except (OSError, ValueError) as error:
        sys.exit(f"{Path(sys.argv[1]).name}: {error}")
