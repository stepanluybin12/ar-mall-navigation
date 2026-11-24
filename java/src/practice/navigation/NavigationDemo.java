package practice.navigation;

import java.io.IOException;
import java.nio.file.Path;

public final class NavigationDemo {
    public static void main(String[] args) {
        if (args.length < 1 || args.length > 2) {
            System.err.println("Использование: NavigationDemo <карта.tsv> [запрос]");
            System.exit(2);
        }
        try {
            MallMap map = new PlanReader().read(Path.of(args[0]));
            var matches = new Catalog(map).search(args.length == 2 ? args[1] : " КНИГИ ");
            System.out.println("Поиск: " + matches);
            if (matches.size() != 1) {
                System.out.println("Маршрут рассчитывается для одного найденного объекта.");
                return;
            }
            String goal = matches.getFirst().nodeId();
            Router router = new Router(map);
            HintBuilder hints = new HintBuilder(map);
            show("Обычный режим", router, hints, goal, PassagePolicy.ALL);
            show("Без лестниц", router, hints, goal, PassagePolicy.WITHOUT_STAIRS);
        } catch (IOException | IllegalArgumentException error) {
            System.err.println(error.getMessage());
            System.exit(1);
        }
    }

    private static void show(String label, Router router, HintBuilder hints, String goal,
                             PassagePolicy policy) {
        var route = router.find("A", goal, policy);
        if (route.isEmpty()) {
            System.out.println(label + ": маршрут недоступен");
            return;
        }
        var found = route.orElseThrow();
        System.out.println(label + ": " + String.join(" → ", found.nodes())
                + " (" + found.distanceM() + " м)");
        hints.build(found).forEach(System.out::println);
    }
}
