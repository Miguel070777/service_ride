import {
  type MaintenanceInterval,
  type MaintenancePlanItem,
  type MaintenancePrediction,
  type MaintenanceScheduleInput,
  type MaintenanceServiceRecord,
  type MaintenanceStatus,
} from "@/types/maintenance";

const MILLISECONDS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a finite, non-negative number.`);
  }
}

function validateInterval(interval: MaintenanceInterval): void {
  const hasKilometerInterval = interval.kilometers !== undefined;
  const hasMonthInterval = interval.months !== undefined;

  if (!hasKilometerInterval && !hasMonthInterval) {
    throw new RangeError("Each maintenance interval needs kilometers, months, or both.");
  }

  if (
    hasKilometerInterval &&
    (!Number.isFinite(interval.kilometers) || interval.kilometers! <= 0)
  ) {
    throw new RangeError("The kilometer interval must be a finite, positive number.");
  }

  if (
    hasMonthInterval &&
    (!Number.isInteger(interval.months) || interval.months! <= 0)
  ) {
    throw new RangeError("The month interval must be a positive whole number.");
  }
}

function parseServiceDate(serviceDate: string): Date {
  const date = new Date(serviceDate);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError(`Invalid service date: ${serviceDate}`);
  }
  return date;
}

function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const sourceYear = result.getUTCFullYear();
  const sourceMonth = result.getUTCMonth();
  const targetMonthIndex = sourceMonth + months;
  const targetYear = sourceYear + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const sourceDay = result.getUTCDate();
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();

  result.setUTCFullYear(targetYear, targetMonth, Math.min(sourceDay, lastDayOfTargetMonth));
  return result;
}

function getLatestServiceRecord(
  component: MaintenancePlanItem["component"],
  serviceHistory: readonly MaintenanceServiceRecord[],
): MaintenanceServiceRecord | null {
  const records = serviceHistory
    .filter((record) => record.component === component)
    .map((record) => ({
      record,
      timestamp: parseServiceDate(record.serviceDate).getTime(),
    }))
    .sort((left, right) => {
      if (left.timestamp !== right.timestamp) {
        return right.timestamp - left.timestamp;
      }
      return right.record.odometerKm - left.record.odometerKm;
    });

  return records[0]?.record ?? null;
}

function getStatus(wearRatio: number): MaintenanceStatus {
  if (wearRatio >= 1) {
    return "URGENTE";
  }
  if (wearRatio >= 0.75) {
    return "PROXIMO";
  }
  return "OPTIMO";
}

function calculatePrediction(
  item: MaintenancePlanItem,
  input: MaintenanceScheduleInput,
  asOfDate: Date,
): MaintenancePrediction {
  validateInterval(item.interval);

  const lastService = getLatestServiceRecord(item.component, input.serviceHistory);

  // Without a service baseline, report the item as due rather than assume it was recently serviced.
  if (lastService === null) {
    return {
      component: item.component,
      kilometersRemaining: 0,
      wearPercentage: 100,
      status: "URGENTE",
      estimatedDueDate: asOfDate.toISOString(),
      lastService: null,
    };
  }

  assertNonNegativeFinite(lastService.odometerKm, "Last service odometer");
  if (lastService.odometerKm > input.currentOdometerKm) {
    throw new RangeError(
      `The last service odometer for ${item.component} cannot exceed the current odometer.`,
    );
  }

  const serviceDate = parseServiceDate(lastService.serviceDate);
  const kilometersSinceService = input.currentOdometerKm - lastService.odometerKm;
  const kilometerInterval = item.interval.kilometers;
  const monthInterval = item.interval.months;

  let wearRatio = 0;
  let kilometersRemaining = Number.POSITIVE_INFINITY;
  const dueDates: Date[] = [];

  if (kilometerInterval !== undefined) {
    const kilometerWear = kilometersSinceService / kilometerInterval;
    const remainingByKilometers = Math.max(0, kilometerInterval - kilometersSinceService);
    wearRatio = Math.max(wearRatio, kilometerWear);
    kilometersRemaining = Math.min(kilometersRemaining, remainingByKilometers);

    if (remainingByKilometers === 0) {
      dueDates.push(asOfDate);
    } else if (input.averageKmPerWeek > 0) {
      dueDates.push(
        new Date(
          asOfDate.getTime() +
            (remainingByKilometers / input.averageKmPerWeek) * MILLISECONDS_PER_WEEK,
        ),
      );
    }
  }

  if (monthInterval !== undefined) {
    const calendarDueDate = addCalendarMonths(serviceDate, monthInterval);
    const totalCalendarInterval = calendarDueDate.getTime() - serviceDate.getTime();
    const elapsedCalendarInterval = Math.max(0, asOfDate.getTime() - serviceDate.getTime());
    const calendarWear = elapsedCalendarInterval / totalCalendarInterval;
    const millisecondsUntilCalendarDue = Math.max(
      0,
      calendarDueDate.getTime() - asOfDate.getTime(),
    );
    const kilometersUntilCalendarDue =
      (millisecondsUntilCalendarDue / MILLISECONDS_PER_WEEK) * input.averageKmPerWeek;

    wearRatio = Math.max(wearRatio, calendarWear);
    kilometersRemaining = Math.min(kilometersRemaining, kilometersUntilCalendarDue);
    dueDates.push(calendarDueDate.getTime() <= asOfDate.getTime() ? asOfDate : calendarDueDate);
  }

  const roundedWearPercentage = Math.min(100, Math.round(wearRatio * 1000) / 10);
  const nextDueDate = dueDates.reduce<Date | null>(
    (earliest, candidate) =>
      earliest === null || candidate.getTime() < earliest.getTime() ? candidate : earliest,
    null,
  );

  return {
    component: item.component,
    kilometersRemaining: Math.ceil(Math.max(0, kilometersRemaining)),
    wearPercentage: roundedWearPercentage,
    status: getStatus(wearRatio),
    estimatedDueDate: nextDueDate?.toISOString() ?? null,
    lastService,
  };
}

export function calculateMaintenanceSchedule(
  input: MaintenanceScheduleInput,
): MaintenancePrediction[] {
  assertNonNegativeFinite(input.currentOdometerKm, "Current odometer");
  assertNonNegativeFinite(input.averageKmPerWeek, "Average kilometers per week");

  const asOfDate = input.asOfDate ? new Date(input.asOfDate) : new Date();
  if (!Number.isFinite(asOfDate.getTime())) {
    throw new RangeError("The calculation date must be valid.");
  }

  return input.maintenanceItems.map((item) =>
    calculatePrediction(item, input, asOfDate),
  );
}
