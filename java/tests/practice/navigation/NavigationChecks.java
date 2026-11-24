package practice.navigation;

import java.nio.file.Path;
import java.util.List;
import practice.navigation.HintBuilder.*;
import practice.navigation.MallMap.*;

public final class NavigationChecks {
    private int passed;

    public static void main(String[] args) throws Exception {
        new NavigationChecks().run(new PlanReader().read(Path.of(args[0])));
    }

    private void run(MallMap map) {
        Catalog catalog = new Catalog(map);
        Router router = new Router(map);
        HintBuilder hints = new HintBuilder(map);

        var shops = catalog.search(" КНИГИ ");
        check("поиск с пробелами и верхним регистром",
                shops.stream().map(Shop::id).toList().equals(List.of("S1")));
        check("закрытый объект исключён", catalog.search("закрыт").isEmpty());
        check("пустой запрос", catalog.search(" ").isEmpty());
        check("нет совпадений", catalog.search("аптека").isEmpty());

        var standard = router.find("A", shops.getFirst().nodeId(), PassagePolicy.ALL).orElseThrow();
        check("путь через лестницу",
                standard.nodes().equals(List.of("A", "B", "C", "F", "G")) && standard.distanceM() == 28);
        check("состав подсказок для обычного пути", hints.build(standard).equals(List.of(
                new Move("B", 10, 90), new Move("C", 8, 90),
                new ChangeFloor("F", "F2", Kind.STAIRS), new Move("G", 6, 90),
                new Arrived("G"))));

        var lift = router.find("A", "G", PassagePolicy.WITHOUT_STAIRS).orElseThrow();
        check("путь через лифт",
                lift.nodes().equals(List.of("A", "B", "E", "F", "G")) && lift.distanceM() == 32);
        check("подсказка о лифте", hints.build(lift).get(1).equals(new ChangeFloor("E", "F2", Kind.LIFT)));
        check("изолированная цель", router.find("A", "Z", PassagePolicy.ALL).isEmpty());

        var same = router.find("A", "A", PassagePolicy.ALL).orElseThrow();
        check("старт совпадает с целью", same.distanceM() == 0 && same.nodes().equals(List.of("A"))
                && hints.build(same).equals(List.of(new Arrived("A"))));
        expectInvalid("неизвестная точка", () -> router.find("A", "???", PassagePolicy.ALL));

        List<Floor> floors = List.of(new Floor("F1", 1, "Первый этаж"));
        List<Node> nodes = List.of(map.node("A"), map.node("B"));
        List<Passage> edges = List.of(new Passage("A", "B", 1, Kind.CORRIDOR, true));
        Router directed = new Router(new MallMap(floors, nodes, edges, List.of()));
        check("направление дуги учитывается", directed.find("A", "B", PassagePolicy.ALL).isPresent()
                && directed.find("B", "A", PassagePolicy.ALL).isEmpty());

        Router closed = new Router(new MallMap(floors, nodes,
                List.of(new Passage("A", "B", 1, Kind.CORRIDOR, false)), List.of()));
        check("закрытый проход исключён", closed.find("A", "B", PassagePolicy.ALL).isEmpty());
        expectInvalid("отрицательная длина", () -> new MallMap(floors, nodes,
                List.of(new Passage("A", "B", -1, Kind.CORRIDOR, true)), List.of()));
        expectInvalid("дублирующийся проход", () ->
                new MallMap(floors, nodes, List.of(edges.getFirst(), edges.getFirst()), List.of()));
        expectInvalid("несуществующая точка магазина", () -> new MallMap(floors, nodes, edges,
                List.of(new Shop("S", "Книги", "Товары", "Z", true))));
        var colocated = List.of(map.node("A"), new Node("B", "F1", 0, 0, "junction"));
        expectInvalid("совпадающие координаты концов на одном этаже", () ->
                new MallMap(floors, colocated, edges, List.of()));
        expectInvalid("пустой маршрут между разными точками", () ->
                new Router.Route("A", "B", List.of(), 0));
        expectInvalid("разрыв цепочки проходов", () -> new Router.Route("A", "C", List.of(
                edges.getFirst(), new Passage("D", "C", 1, Kind.CORRIDOR, true)), 2));
        expectInvalid("длина маршрута расходится с суммой проходов", () ->
                new Router.Route("A", "B", edges, 11));
        System.out.println("Пройдено проверок: " + passed);
    }

    private void expectInvalid(String label, Runnable operation) {
        try {
            operation.run();
        } catch (IllegalArgumentException expected) {
            check(label, true);
            return;
        }
        check(label, false);
    }

    private void check(String label, boolean success) {
        if (!success) {
            throw new AssertionError(label);
        }
        passed++;
        System.out.println("OK — " + label);
    }
}
