import { Spinner } from "@/components/ui/shadcn-io/spinner";
import "@/index.css";

import { mountWidget, useToolOutput } from "skybridge/web";
import { useState, useEffect } from "react";

type CaughtPokemon = {
  id: number;
  name: string;
  caughtAt: string;
  userId: string;
  imageUrl: string;
  types: string[];
};

type CollectionData = {
  pokemon: CaughtPokemon[];
  userId: string;
};

const typesSvgs = {
  bug: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/bug.svg",
  dark: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/dark.svg",
  dragon: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/dragon.svg",
  electric: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/electric.svg",
  fairy: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/fairy.svg",
  fighting: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/fighting.svg",
  fire: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/fire.svg",
  flying: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/flying.svg",
  ghost: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/ghost.svg",
  grass: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/grass.svg",
  ground: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/ground.svg",
  ice: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/ice.svg",
  normal: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/normal.svg",
  poison: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/poison.svg",
  psychic: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/psychic.svg",
  rock: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/rock.svg",
  steel: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/steel.svg",
  water: "https://raw.githubusercontent.com/partywhale/pokemon-type-icons/refs/heads/main/icons/water.svg",
};

const typesToClassnames: Record<
  string,
  {
    background: {
      widget: string;
      tiles: string;
    };
    text: string;
  }
> = {
  bug: {
    background: { widget: "bg-gray-100", tiles: "bg-gray-50" },
    text: "text-gray-600",
  },
  dark: {
    background: { widget: "bg-gray-100", tiles: "bg-gray-50" },
    text: "text-gray-600",
  },
  dragon: {
    background: { widget: "bg-purple-100", tiles: "bg-purple-50" },
    text: "text-purple-600",
  },
  electric: {
    background: { widget: "bg-yellow-100", tiles: "bg-yellow-50" },
    text: "text-yellow-600",
  },
  fairy: {
    background: { widget: "bg-pink-100", tiles: "bg-pink-50" },
    text: "text-pink-600",
  },
  fighting: {
    background: { widget: "bg-red-100", tiles: "bg-red-50" },
    text: "text-red-600",
  },
  fire: {
    background: { widget: "bg-orange-100", tiles: "bg-orange-50" },
    text: "text-orange-600",
  },
  flying: {
    background: { widget: "bg-blue-100", tiles: "bg-blue-50" },
    text: "text-blue-600",
  },
  ghost: {
    background: { widget: "bg-purple-100", tiles: "bg-purple-50" },
    text: "text-purple-600",
  },
  grass: {
    background: { widget: "bg-green-100", tiles: "bg-green-50" },
    text: "text-green-600",
  },
  ground: {
    background: { widget: "bg-[#D7CCC8]", tiles: "bg-[#EFEBE9]" },
    text: "text-[#6D4C41]",
  },
  ice: {
    background: { widget: "bg-blue-100", tiles: "bg-blue-50" },
    text: "text-blue-600",
  },
  normal: {
    background: { widget: "bg-gray-100", tiles: "bg-gray-50" },
    text: "text-gray-600",
  },
  poison: {
    background: { widget: "bg-purple-100", tiles: "bg-purple-50" },
    text: "text-purple-600",
  },
  psychic: {
    background: { widget: "bg-pink-100", tiles: "bg-pink-50" },
    text: "text-pink-600",
  },
  rock: {
    background: { widget: "bg-gray-100", tiles: "bg-gray-50" },
    text: "text-gray-600",
  },
  steel: {
    background: { widget: "bg-gray-100", tiles: "bg-gray-50" },
    text: "text-gray-600",
  },
  water: {
    background: { widget: "bg-blue-100", tiles: "bg-blue-50" },
    text: "text-blue-600",
  },
};

const PokemonCard = ({
  pokemon,
  onRelease,
  isReleasing,
}: {
  pokemon: CaughtPokemon;
  onRelease: (id: number) => void;
  isReleasing: boolean;
}) => {
  const primaryType = pokemon.types[0] || "normal";
  const typeStyle = typesToClassnames[primaryType] || typesToClassnames["normal"];

  return (
    <div className={`rounded-lg overflow-hidden shadow-lg ${typeStyle.background.tiles}`}>
      {/* Image section with type-based background */}
      <div className={`h-30 flex items-center justify-center ${typeStyle.background.widget}`}>
        <img src={pokemon.imageUrl} alt={pokemon.name} className="w-24 h-24 object-contain drop-shadow-lg" />
      </div>

      {/* Info section */}
      <div className="p-3">
        <div className="flex justify-between items-start mb-2">
          <div>
            <h3 className="font-bold text-sm uppercase">{pokemon.name}</h3>
            <p className={`text-xs font-semibold ${typeStyle.text}`}>#{String(pokemon.id).padStart(3, "0")}</p>
          </div>
          {/* Type icons */}
          <div className="flex gap-1">
            {pokemon.types.slice(0, 2).map((type) => (
              <img
                key={type}
                src={typesSvgs[type as keyof typeof typesSvgs]}
                alt={type}
                className="w-4 h-4"
              />
            ))}
          </div>
        </div>

        {/* Caught date */}
        <p className="text-xs text-gray-500 mb-2">
          Caught: {new Date(pokemon.caughtAt).toLocaleDateString()}
        </p>

        {/* Release button */}
        <button
          onClick={() => onRelease(pokemon.id)}
          disabled={isReleasing}
          className="w-full py-1.5 text-xs font-semibold rounded bg-red-500 text-white hover:bg-red-600 disabled:bg-gray-400 disabled:cursor-not-allowed transition-all active:scale-95"
        >
          {isReleasing ? "Releasing..." : "Release"}
        </button>
      </div>
    </div>
  );
};

function Collection() {
  const data = useToolOutput() as CollectionData | null;
  const [pokemon, setPokemon] = useState<CaughtPokemon[]>([]);
  const [releasingIds, setReleasingIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.pokemon) {
      // Sort by most recent first
      const sorted = [...data.pokemon].sort(
        (a, b) => new Date(b.caughtAt).getTime() - new Date(a.caughtAt).getTime(),
      );
      setPokemon(sorted);

      // Request PiP mode for better grid visibility
      if (window.openai?.requestDisplayMode) {
        window.openai.requestDisplayMode({ mode: "pip" });
      }
    }
  }, [data]);

  const handleRelease = async (pokemonId: number) => {
    if (!data || !window.openai || releasingIds.has(pokemonId)) return;

    setReleasingIds((prev) => new Set(prev).add(pokemonId));
    setError(null);

    try {
      await window.openai.callTool("release_pokemon", {
        pokemonId,
        userId: data.userId,
      });

      // Remove from local state (optimistic update)
      setPokemon((prev) => prev.filter((p) => p.id !== pokemonId));

      // Send follow-up message
      const releasedPokemon = pokemon.find((p) => p.id === pokemonId);
      if (releasedPokemon) {
        await window.openai.sendFollowUpMessage({
          prompt: `I released ${releasedPokemon.name} from my collection.`,
        });
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to release Pokemon";
      setError(errorMessage);
      console.error("Failed to release Pokemon:", err);

      // Clear error after 3 seconds
      setTimeout(() => setError(null), 3000);
    } finally {
      setReleasingIds((prev) => {
        const next = new Set(prev);
        next.delete(pokemonId);
        return next;
      });
    }
  };

  // Loading state
  if (!data) {
    return (
      <div className="flex justify-center items-center h-40">
        <Spinner />
      </div>
    );
  }

  // Empty state - show nothing per requirements
  if (pokemon.length === 0) {
    return null;
  }

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold mb-4">My Collection ({pokemon.length} Pokemon)</h2>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {pokemon.map((p) => (
          <PokemonCard
            key={`${p.id}-${p.caughtAt}`}
            pokemon={p}
            onRelease={handleRelease}
            isReleasing={releasingIds.has(p.id)}
          />
        ))}
      </div>

      {/* Error toast */}
      {error && (
        <div className="fixed bottom-4 right-4 bg-red-100 text-red-800 px-4 py-2 rounded-lg shadow-lg">
          {error}
        </div>
      )}
    </div>
  );
}

export default Collection;

mountWidget(<Collection />);
