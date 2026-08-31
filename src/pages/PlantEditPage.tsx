import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PlantForm } from '../components/PlantForm'
import { usePlant } from '../hooks/usePlant'
import { useSpaces } from '../hooks/useSpaces'
import { plantService, type PlantFormInput } from '../services/plantService'

function plantToFormInput(plant: import('../domain/types').Plant): PlantFormInput {
  return {
    nickname: plant.nickname,
    commonName: plant.commonName,
    scientificName: plant.scientificName,
    cultivar: plant.cultivar,
    acquiredDate: plant.acquiredDate,
    source: plant.source,
    purchasePrice: plant.purchasePrice,
    purchaseCurrency: plant.purchaseCurrency,
    conditionAtAcquisition: plant.conditionAtAcquisition,
    estimatedAge: plant.estimatedAge,
    lifeStage: plant.lifeStage,
    family: plant.family,
    genus: plant.genus,
    originRegion: plant.originRegion,
    description: plant.description,
    appearanceNotes: plant.appearanceNotes,
    growthForm: plant.growthForm,
    matureSize: plant.matureSize,
    petSafety: plant.petSafety,
    currentSpaceId: plant.currentSpaceId,
    personalNotes: plant.personalNotes,
    whyIBoughtIt: plant.whyIBoughtIt,
    favoriteFeatures: plant.favoriteFeatures,
  }
}

export function PlantEditPage() {
  const { t } = useTranslation()
  const { plantId } = useParams<{ plantId: string }>()
  const navigate = useNavigate()
  const { plant, notFound, loading, error } = usePlant(plantId)
  const { spaces, spacesById } = useSpaces()
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  if (loading) {
    return <p className="py-20 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-red-800">{t('common.loadError')}</p>
      </div>
    )
  }
  if (notFound || !plant) {
    return (
      <div className="py-20 text-center">
        <p className="font-serif text-stone-600">{t('plantDetail.notFound')}</p>
        <Link
          to="/plants"
          className="mt-4 inline-block text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800"
        >
          {t('plantDetail.backToList')}
        </Link>
      </div>
    )
  }

  async function handleSubmit(input: PlantFormInput) {
    if (!plant) return
    setSubmitting(true)
    setServerError(null)
    try {
      await plantService.updatePlant(plant.id, input)
      navigate(`/plants/${plant.id}`)
    } catch (err) {
      setServerError(t('form.error.saveFailed'))
      console.error('[plant-archive] update plant failed:', err)
      setSubmitting(false)
    }
  }

  return (
    <div>
      <header className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          {t('plantEdit.subtitle')}
        </p>
        <h1 className="mt-1 font-serif text-2xl text-stone-900">{plant.commonName}</h1>
      </header>

      <PlantForm
        initial={plantToFormInput(plant)}
        spaces={spaces}
        spacesById={spacesById}
        submitLabel={t('plantEdit.submit')}
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/plants/${plant.id}`)}
        submitting={submitting}
        serverError={serverError}
      />
    </div>
  )
}
