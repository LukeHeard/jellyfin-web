import React, { FunctionComponent } from 'react';

import Loading from 'components/loading/LoadingComponent';
import { CardShape } from 'components/cardbuilder/utils/shape';
import globalize from 'lib/globalize';
import type { CardOptions } from 'types/cardOptions';

import { useSearchSuggestions } from '../api/useSearchSuggestions';
import SearchResultsRow from './SearchResultsRow';

type SearchSuggestionsProps = {
    parentId?: string | null;
};

// Defined once, so the row doesn't rebuild its cards on every render.
const CARD_OPTIONS: CardOptions = {
    shape: CardShape.PortraitOverflow,
    scalable: true,
    showTitle: true,
    showYear: true,
    overlayText: false,
    centerText: true,
    allowBottomPadding: false,
    lazy: true
};

const SearchSuggestions: FunctionComponent<SearchSuggestionsProps> = ({ parentId }) => {
    const { data: suggestions, isPending } = useSearchSuggestions(parentId || undefined);

    if (isPending) return <Loading />;

    return (
        <div className='searchSuggestions padded-top'>
            <SearchResultsRow
                title={globalize.translate('Suggestions')}
                items={suggestions}
                cardOptions={CARD_OPTIONS}
            />
        </div>
    );
};

export default SearchSuggestions;
