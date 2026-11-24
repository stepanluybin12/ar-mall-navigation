package practice.navigation;

import java.util.*;
import practice.navigation.MallMap.Kind;
import practice.navigation.MallMap.Node;
import practice.navigation.MallMap.Passage;
import practice.navigation.Router.Route;

public final class HintBuilder {
    public sealed interface Hint permits Move, ChangeFloor, Arrived {}

    public record Move(String to, double lengthM, double yawDeg) implements Hint {}
    public record ChangeFloor(String to, String targetFloor, Kind kind) implements Hint {}
    public record Arrived(String nodeId) implements Hint {}

    private final MallMap map;

    public HintBuilder(MallMap map) {
        this.map = map;
    }

    public List<Hint> build(Route route) {
        List<Hint> result = new ArrayList<>();
        for (Passage passage : route.passages()) {
            Node from = map.node(passage.source());
            Node to = map.node(passage.target());
            if (from.floorId().equals(to.floorId())) {
                double angle = Math.toDegrees(Math.atan2(to.x() - from.x(), to.z() - from.z()));
                double yaw = Math.rint(((angle + 360) % 360) * 100) / 100;
                result.add(new Move(to.id(), passage.lengthM(), yaw % 360));
            } else {
                result.add(new ChangeFloor(to.id(), to.floorId(), passage.kind()));
            }
        }
        result.add(new Arrived(route.goal()));
        return List.copyOf(result);
    }
}
