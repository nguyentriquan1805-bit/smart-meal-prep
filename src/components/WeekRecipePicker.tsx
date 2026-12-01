"use client";
import { useEffect, useId, useState } from "react";
import type { Recipe } from "@/lib/types";
import { searchCurationRecipes } from "@/lib/curation-types";
import { currency } from "@/lib/domain";
import DishImage from "./DishImage";

export default function WeekRecipePicker({
  label,
  recipes,
  value,
  onChange,
}: {
  label: string;
  recipes: Recipe[];
  value: string;
  onChange: (id: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = recipes.find((recipe) => recipe.id === value);
  const results = searchCurationRecipes(recipes, query ?? "");
  useEffect(() => {
    if (open)
      document
        .getElementById(id + "-option-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, id, open]);
  const display = (recipe: Recipe) =>
    `${recipe.data.dishCode ? recipe.data.dishCode + " · " : ""}${recipe.name}`;
  function pick(recipe: Recipe) {
    onChange(recipe.id);
    setQuery(null);
    setOpen(false);
  }
  return (
    <div
      className="field week-recipe-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setQuery(null);
        }
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="week-recipe-input">
        <input
          id={id}
          role="combobox"
          autoComplete="off"
          value={query ?? (selected ? display(selected) : "")}
          placeholder="Nhập tên hoặc mã món…"
          aria-expanded={open}
          aria-controls={id + "-list"}
          aria-autocomplete="list"
          aria-activedescendant={
            open && results[active] ? id + "-option-" + active : undefined
          }
          onFocus={() => {
            setQuery("");
            setOpen(true);
            setActive(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              setQuery(null);
              event.preventDefault();
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((index) =>
                Math.max(
                  0,
                  Math.min(
                    results.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (open && results[active]) pick(results[active]);
            }
          }}
        />
        {selected && (
          <button
            type="button"
            className="week-recipe-clear"
            aria-label={`Bỏ món ${label}`}
            onClick={() => {
              onChange("");
              setQuery("");
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m6 6 12 12M6 18 18 6"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          </button>
        )}
      </div>
      {open && (
        <div
          className="week-recipe-results"
          id={id + "-list"}
          role="listbox"
          aria-label={`Gợi ý món ${label}`}
        >
          {!results.length && (
            <p role="status">
              Không có món phù hợp trong {recipes.length} món của tuần.
            </p>
          )}
          {results.map((recipe, index) => (
            <button
              type="button"
              key={recipe.id}
              role="option"
              id={id + "-option-" + index}
              aria-selected={value === recipe.id}
              className={index === active ? "highlighted" : ""}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(recipe)}
            >
              <DishImage candidates={[recipe.data.image]} alt="" />
              <span>
                <strong>{recipe.data.dishCode ?? "Món tuần"}</strong>
                <span>{recipe.name}</span>
              </span>
              <small>{currency(recipe.data.price)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
