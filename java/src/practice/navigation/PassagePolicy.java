package practice.navigation;

import practice.navigation.MallMap.Kind;
import practice.navigation.MallMap.Passage;

@FunctionalInterface
public interface PassagePolicy {
    PassagePolicy ALL = passage -> true;
    PassagePolicy WITHOUT_STAIRS = passage -> passage.kind() != Kind.STAIRS;

    boolean permits(Passage passage);
}
