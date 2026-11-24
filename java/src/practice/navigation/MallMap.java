package practice.navigation;

import java.util.*;
import java.util.function.Function;

public final class MallMap {
    public record Floor(String id, int number, String name) {}
    public record Node(String id, String floorId, double x, double z, String kind) {}
    public record Shop(String id, String name, String category, String nodeId, boolean active) {}
    public enum Kind { CORRIDOR, STAIRS, LIFT }
    public record Passage(String source, String target, double lengthM, Kind kind, boolean enabled) {}
    private record Ends(String source, String target) {}

    private final Map<String, Floor> floors;
    private final Map<String, Node> nodes;
    private final List<Shop> shops;
    private final Map<String, List<Passage>> outgoing;

    public MallMap(List<Floor> floors, List<Node> nodes, List<Passage> passages,
                   List<Shop> shops) {
        this.floors = index(floors, Floor::id);
        this.nodes = index(nodes, Node::id);
        this.shops = List.copyOf(shops);
        index(this.shops, Shop::id);

        Map<String, List<Passage>> adjacency = new HashMap<>();
        for (Node node : nodes) {
            if (!this.floors.containsKey(node.floorId())
                    || !Double.isFinite(node.x()) || !Double.isFinite(node.z())) {
                throw new IllegalArgumentException("Некорректная точка " + node.id());
            }
            adjacency.put(node.id(), new ArrayList<>());
        }
        Set<Ends> pairs = new HashSet<>();
        for (Passage passage : passages) {
            Node source = node(passage.source());
            Node target = node(passage.target());
            if (source.equals(target) || !pairs.add(new Ends(source.id(), target.id()))
                    || !Double.isFinite(passage.lengthM()) || passage.lengthM() <= 0
                    || passage.kind() == null
                    || (passage.kind() == Kind.CORRIDOR
                        && !source.floorId().equals(target.floorId()))) {
                throw new IllegalArgumentException("Некорректный проход " + passage);
            }
            if (source.floorId().equals(target.floorId())
                    && source.x() == target.x() && source.z() == target.z()) {
                throw new IllegalArgumentException("Совпадают координаты концов прохода "
                        + source.id() + " → " + target.id());
            }
            adjacency.get(source.id()).add(passage);
        }
        for (Shop shop : this.shops) {
            node(shop.nodeId());
            if (shop.name().isBlank()) {
                throw new IllegalArgumentException("Пустое название объекта " + shop.id());
            }
        }
        adjacency.replaceAll((id, edges) -> List.copyOf(edges));
        outgoing = Map.copyOf(adjacency);
    }

    public Node node(String id) {
        Node node = nodes.get(id);
        if (node == null) {
            throw new IllegalArgumentException("Неизвестная точка " + id);
        }
        return node;
    }

    public List<Passage> outgoing(String id) {
        node(id);
        return outgoing.get(id);
    }

    public List<Shop> shops() {
        return shops;
    }

    private static <T> Map<String, T> index(List<T> rows, Function<T, String> identifier) {
        Map<String, T> result = new HashMap<>();
        for (T row : rows) {
            String id = identifier.apply(row);
            if (id == null || id.isBlank() || result.putIfAbsent(id, row) != null) {
                throw new IllegalArgumentException("Некорректный или повторный ID " + id);
            }
        }
        return Map.copyOf(result);
    }
}
