package practice.navigation;

import java.util.List;
import java.util.Locale;
import practice.navigation.MallMap.Shop;

public final class Catalog {
    private final MallMap map;

    public Catalog(MallMap map) {
        this.map = map;
    }

    public List<Shop> search(String query) {
        String normalized = query.strip().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty()) {
            return List.of();
        }
        return map.shops().stream()
                .filter(Shop::active)
                .filter(shop -> shop.name().toLowerCase(Locale.ROOT).contains(normalized))
                .toList();
    }
}
