'use client';

import { volumesApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

async function loadMounts() {
  const containers = await volumesApi.list();
  const groups = await Promise.all(containers.map(async (container) => {
    const { volumes } = await volumesApi.getForContainer(container.id);
    return volumes.map((v) => [container.name || container.id, v.host_path, v.container_path, v.mode]);
  }));
  return groups.flat();
}

export default function VolumesPage() {
  const query = useEngineQuery(loadMounts);
  return <EngineView title="Volume mounts" query={query}>
    <Records columns={['Container', 'Host path', 'Mount point', 'Mode']} rows={query.data} empty="No volumes mounted."/>
  </EngineView>;
}
