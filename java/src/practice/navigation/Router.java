package practice.navigation;

import java.util.*;
import practice.navigation.MallMap.Passage;

public final class Router {
    public record Route(String start, String goal, List<Passage> passages, double distanceM) {
        public Route {
            passages = List.copyOf(passages);
        }

        public List<String> nodes() {
            List<String> result = new ArrayList<>();
            result.add(start);
            for (Passage passage : passages) {
                result.add(passage.target());
            }
            return List.copyOf(result);
        }
    }

    private record Candidate(String id, double distance) {}

    private final MallMap map;

    public Router(MallMap map) {
        this.map = map;
    }

    public Optional<Route> find(String start, String goal, PassagePolicy policy) {
        map.node(start);
        map.node(goal);
        Map<String, Double> best = new HashMap<>();
        Map<String, Passage> previous = new HashMap<>();
        PriorityQueue<Candidate> queue = new PriorityQueue<>(
                Comparator.comparingDouble(Candidate::distance).thenComparing(Candidate::id));
        best.put(start, 0.0);
        queue.add(new Candidate(start, 0.0));

        while (!queue.isEmpty()) {
            Candidate current = queue.remove();
            if (current.distance() > best.get(current.id())) {
                continue;
            }
            if (current.id().equals(goal)) {
                return Optional.of(reconstruct(start, current, previous));
            }
            for (Passage passage : map.outgoing(current.id())) {
                if (!passage.enabled() || !policy.permits(passage)) {
                    continue;
                }
                double distance = current.distance() + passage.lengthM();
                if (distance < best.getOrDefault(passage.target(), Double.POSITIVE_INFINITY)) {
                    best.put(passage.target(), distance);
                    previous.put(passage.target(), passage);
                    queue.add(new Candidate(passage.target(), distance));
                }
            }
        }
        return Optional.empty();
    }

    private Route reconstruct(String start, Candidate goal, Map<String, Passage> previous) {
        Deque<Passage> path = new ArrayDeque<>();
        for (String id = goal.id(); !id.equals(start); ) {
            Passage passage = previous.get(id);
            path.addFirst(passage);
            id = passage.source();
        }
        return new Route(start, goal.id(), List.copyOf(path), goal.distance());
    }
}
