import { useEffect, useState } from 'react';

import {
  fetchResources,
  resolveApiErrorMessage,
  type Identity,
  type Resource,
  type ResourceType,
} from '../api/campushubApi';
import styles from './ResourceList.module.css';

const RESOURCE_TYPE_FILTERS: ReadonlyArray<ResourceType | 'ALL'> = [
  'ALL',
  'ROOM',
  'EQUIPMENT',
  'LAB',
];

export interface ResourceListProps {
  identity: Identity;
  onBook: (resource: Resource) => void;
}

function ResourceList({ identity, onBook }: ResourceListProps): React.JSX.Element {
  const [typeFilter, setTypeFilter] = useState<ResourceType | 'ALL'>('ALL');
  const [resources, setResources] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    async function loadResources(): Promise<void> {
      setIsLoading(true);
      setError(undefined);
      try {
        const result = await fetchResources(
          identity,
          typeFilter === 'ALL' ? undefined : typeFilter,
        );
        if (!cancelled) {
          setResources(result);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(resolveApiErrorMessage(loadError, 'Failed to load resources.'));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadResources();

    return (): void => {
      cancelled = true;
    };
  }, [identity, typeFilter]);

  return (
    <section>
      <div className={styles.filters}>
        {RESOURCE_TYPE_FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            className={option === typeFilter ? styles.filterButtonActive : styles.filterButton}
            onClick={() => setTypeFilter(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {isLoading && <p className={styles.status}>Loading resources…</p>}
      {error !== undefined && <p className={styles.errorText}>{error}</p>}
      {!isLoading && error === undefined && resources.length === 0 && (
        <p className={styles.empty}>No resources match this filter.</p>
      )}

      <div className={styles.grid}>
        {resources.map((resource) => (
          <article
            key={resource.id}
            className={styles.card}
            aria-labelledby={`resource-${resource.id}-name`}
          >
            <div className={styles.cardHeader}>
              <h3 id={`resource-${resource.id}-name`} className={styles.cardName}>
                {resource.name}
              </h3>
              <span className={styles.cardType}>{resource.type}</span>
            </div>
            <p className={styles.cardLocation}>{resource.location}</p>
            <span
              className={resource.isAvailable ? styles.badgeAvailable : styles.badgeUnavailable}
            >
              {resource.isAvailable ? 'Available' : 'Unavailable'}
            </span>
            <button
              type="button"
              className={styles.bookButton}
              disabled={!resource.isAvailable}
              onClick={() => onBook(resource)}
            >
              Book
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

export { ResourceList };
