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
    for collection, (label, *fields) in COLUMNS.items():
        rows.extend("\t".join([label, *(cell(row[key]) for key in fields)])
                    for row in plan[collection])
    Path(output_path).write_text("\n".join(rows) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:])
