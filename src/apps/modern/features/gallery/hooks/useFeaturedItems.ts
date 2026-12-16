import type { Api } from '@jellyfin/sdk/lib/api';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models/image-type';
import { ItemFields } from '@jellyfin/sdk/lib/generated-client/models/item-fields';
import { ItemSortBy } from '@jellyfin/sdk/lib/generated-client/models/item-sort-by';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { AxiosRequestConfig } from 'axios';

import { useApi } from 'hooks/useApi';
import type { ItemDto } from 'types/base/models/item-dto';

const FEATURED_COUNT = 7;

/** An item is worth featuring when it has a backdrop to fill the screen with. */
const isFeaturable = (item: ItemDto) => !!item.BackdropImageTags?.length;

const fetchFeaturedItems = async (
    api: Api,
    userId: string,
    options?: AxiosRequestConfig
) => {
    const response = await getLibraryApi(api).getItems({
        userId,
        recursive: true,
        includeItemTypes: [ BaseItemKind.Movie, BaseItemKind.Series ],
        imageTypes: [ ImageType.Backdrop ],
        sortBy: [ ItemSortBy.Random ],
        fields: [ ItemFields.Overview, ItemFields.Genres, ItemFields.Taglines ],
        enableImageTypes: [ ImageType.Backdrop, ImageType.Logo, ImageType.Primary ],
        imageTypeLimit: 1,
        enableUserData: true,
        limit: 40
    }, options);

    const items = (response.data.Items ?? []) as ItemDto[];
    const featurable = items.filter(isFeaturable);
    // Prefer titles with logo art: they look far better over a backdrop.
    const withLogo = featurable.filter(item => item.ImageTags?.Logo);
    const withoutLogo = featurable.filter(item => !item.ImageTags?.Logo);
    return [ ...withLogo, ...withoutLogo ].slice(0, FEATURED_COUNT);
};

export const useFeaturedItems = () => {
    const { api, user } = useApi();
    const userId = user?.Id;

    return useQuery(queryOptions({
        queryKey: [ 'Gallery', 'Featured', userId ],
        queryFn: ({ signal }) => fetchFeaturedItems(api!, userId!, { signal }),
        enabled: !!api && !!userId,
        // Keep the same selection while browsing; reshuffle on a later visit.
        staleTime: 15 * 60 * 1000
    }));
};
