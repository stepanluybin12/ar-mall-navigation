package practice.navigation;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import practice.navigation.MallMap.*;

public final class PlanReader {
    public MallMap read(Path path) throws IOException {
        List<Floor> floors = new ArrayList<>();
        List<Node> nodes = new ArrayList<>();
        List<Passage> passages = new ArrayList<>();
        List<Shop> shops = new ArrayList<>();
        try (var input = Files.newBufferedReader(path)) {
            String line;
            int row = 0;
            while ((line = input.readLine()) != null) {
                row++;
                String[] cells = line.split("\\t", -1);
                try {
                    switch (cells[0]) {
                        case "floor" -> {
                            requireColumns(cells, 4);
                            floors.add(new Floor(cells[1], Integer.parseInt(cells[2]), cells[3]));
                        }
                        case "node" -> {
                            requireColumns(cells, 6);
                            nodes.add(new Node(cells[1], cells[2], Double.parseDouble(cells[3]),
                                    Double.parseDouble(cells[4]), cells[5]));
                        }
                        case "passage" -> {
                            requireColumns(cells, 6);
                            passages.add(new Passage(cells[1], cells[2], Double.parseDouble(cells[3]),
                                    Kind.valueOf(cells[4].toUpperCase(Locale.ROOT)), flag(cells[5])));
                        }
                        case "shop" -> {
                            requireColumns(cells, 6);
                            shops.add(new Shop(cells[1], cells[2], cells[3], cells[4], flag(cells[5])));
                        }
                        default -> throw new IllegalArgumentException("Неизвестный тип строки");
                    }
                } catch (IllegalArgumentException error) {
                    throw new IllegalArgumentException("Строка " + row + ": " + error.getMessage(), error);
                }
            }
        }
        return new MallMap(floors, nodes, passages, shops);
    }

    private static void requireColumns(String[] cells, int size) {
        if (cells.length != size) {
            throw new IllegalArgumentException("Неверное количество полей");
        }
    }

    private static boolean flag(String value) {
        return switch (value) {
            case "true" -> true;
            case "false" -> false;
            default -> throw new IllegalArgumentException("Ожидается true или false");
        };
    }
}
